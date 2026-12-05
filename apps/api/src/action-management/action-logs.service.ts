import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  actionLogPageSize, type ActionLogCreate, type ActionLogDto, type ActionLogList, type ActionLogReportSummary,
  type ActionLogQuery, type ActionLogUpdate,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { FeaturePolicyService } from '../feature-control/feature-policy.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const includeActionName = { action: { select: { name: true } } } as const;
type LogWithAction = Prisma.ActionLogGetPayload<{ include: typeof includeActionName }>;

function logDateRange(from?: string, to?: string) {
  return { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined };
}

function toDto(log: LogWithAction): ActionLogDto {
  const { id, actionId, action, logDate, category, title, content, source, note } = log;
  return { id, actionId, actionName: action.name, logDate: logDate.toISOString().slice(0, 10),
    category, title, content, source, note };
}

function futureLogDate() {
  const message = 'Ngày thực hiện phải từ hôm nay trở về trước.';
  return new BadRequestException({ statusCode: 400, message, issues: [{ field: 'logDate', message }] });
}

function hasPrismaCode(error: unknown, code: string) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function logNotFound() {
  return new NotFoundException('Không tìm thấy Action Log.');
}

@Injectable()
export class ActionLogsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly features: FeaturePolicyService,
  ) {}

  async list(accountId: string, { actionId, from, to, category, cursor }: ActionLogQuery): Promise<ActionLogList> {
    await this.features.assertActionLogReadable();
    if (actionId) await this.requireAction(this.prisma, accountId, actionId);
    const where: Prisma.ActionLogWhereInput = { accountId, actionId, category };
    if (from || to) {
      where.logDate = logDateRange(from, to);
    }
    if (cursor) {
      const [date, timestamp, id] = cursor.split('~');
      const logDate = new Date(date);
      const createdAt = new Date(timestamp);
      where.OR = [
        { logDate: { lt: logDate } },
        { logDate, createdAt: { lt: createdAt } },
        { logDate, createdAt, id: { lt: id } },
      ];
    }
    const rows = await this.prisma.actionLog.findMany({
      where, include: includeActionName, take: actionLogPageSize + 1,
      orderBy: [{ logDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    const items = rows.slice(0, actionLogPageSize).map(toDto);
    const last = rows[actionLogPageSize - 1];
    const nextCursor: ActionLogList['nextCursor'] = rows.length > actionLogPageSize
      ? `${last.logDate.toISOString().slice(0, 10)}~${last.createdAt.toISOString()}~${last.id}`
      : null;
    return { items, nextCursor };
  }

  async summarizePeriod(accountId: string, startDate: string, endDate: string): Promise<ActionLogReportSummary> {
    const groups = await this.prisma.actionLog.groupBy({
      by: ['actionId'],
      where: { accountId, logDate: logDateRange(startDate, endDate) },
      _count: { _all: true },
    });
    return { logCount: groups.reduce((total, group) => total + group._count._all, 0), actionsWithLogs: groups.length };
  }

  async read(accountId: string, id: string): Promise<ActionLogDto> {
    await this.features.assertActionLogReadable();
    const log = await this.prisma.actionLog.findUnique({ where: { id, accountId }, include: includeActionName });
    if (!log) throw logNotFound();
    return toDto(log);
  }

  async create(accountId: string, input: ActionLogCreate): Promise<{ log: ActionLogDto; created: boolean }> {
    const { clientRequestId, actionId, logDate, category, title, content } = input;
    const source = input.source || null;
    const note = input.note || null;
    const payloadHash = createHash('sha256')
      .update(JSON.stringify([actionId, logDate, category, title, content, source, note])).digest('hex');

    try {
      return await this.features.withActionLogWrite(async tx => {
        if (logDate > await this.preferences.getToday(accountId, new Date(), tx)) {
          // A time zone change can put an existing request's date ahead of today.
          const replay = await this.replay(tx, accountId, clientRequestId, payloadHash, { exactPayload: true });
          if (replay) return replay;
          throw futureLogDate();
        }
        await this.requireAction(tx, accountId, actionId);
        const log = await tx.actionLog.create({
          data: {
            accountId, actionId, logDate: new Date(logDate), category, title, content, source, note,
            request: { create: { accountId, clientRequestId, payloadHash } },
          },
          include: includeActionName,
        });
        return { log: toDto(log), created: true };
      });
    } catch (error) {
      if (hasPrismaCode(error, 'P2003')) throw new NotFoundException('Không tìm thấy Action.');
      if (!hasPrismaCode(error, 'P2002')) throw error;

      // PostgreSQL rolls back the losing transaction before we read the winning request.
      return this.features.withActionLogWrite(async tx => {
        const replay = await this.replay(tx, accountId, clientRequestId, payloadHash);
        if (!replay) throw error;
        return replay;
      });
    }
  }

  async update(accountId: string, id: string, input: ActionLogUpdate): Promise<ActionLogDto> {
    const { logDate, source, note, ...fields } = input;
    try {
      return await this.features.withActionLogWrite(async tx => {
        if (logDate && logDate > await this.preferences.getToday(accountId, new Date(), tx)) throw futureLogDate();
        const log = await tx.actionLog.update({
          where: { id, accountId },
          data: {
            ...fields,
            logDate: logDate === undefined ? undefined : new Date(logDate),
            source: source === '' ? null : source,
            note: note === '' ? null : note,
          },
          include: includeActionName,
        });
        return toDto(log);
      });
    } catch (error) {
      if (hasPrismaCode(error, 'P2025')) throw logNotFound();
      throw error;
    }
  }

  async remove(accountId: string, id: string): Promise<void> {
    await this.features.withActionLogWrite(async tx => {
      const { count } = await tx.actionLog.deleteMany({ where: { id, accountId } });
      if (!count) throw logNotFound();
    });
  }

  private async replay(
    tx: Prisma.TransactionClient, accountId: string, clientRequestId: string, payloadHash: string, { exactPayload = false } = {},
  ) {
    const request = await tx.actionLogRequest.findUnique({
      where: {
        accountId_clientRequestId: { accountId, clientRequestId },
        payloadHash: exactPayload ? payloadHash : undefined,
      },
      include: { log: { include: includeActionName } },
    });
    if (!request) return null;
    if (request.payloadHash !== payloadHash) {
      throw new ConflictException('Mã lần gửi đã được dùng với nội dung khác. Hãy xem lại Action Log đã tạo.');
    }
    if (!request.log) throw new NotFoundException('Action Log của lần gửi này đã bị xóa.');
    return { log: toDto(request.log), created: false };
  }

  private async requireAction(db: Prisma.TransactionClient, accountId: string, id: string) {
    const action = await db.action.findUnique({ where: { id, accountId, kind: 'ACTION' }, select: { id: true } });
    if (!action) throw new NotFoundException('Không tìm thấy Action.');
  }
}
