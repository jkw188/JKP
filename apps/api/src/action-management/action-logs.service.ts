import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  actionLogPageSize, applicationDate, type ActionLogCreate, type ActionLogDto, type ActionLogList,
  type ActionLogQuery, type ActionLogUpdate,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

const includeActionName = { action: { select: { name: true } } } as const;
type LogWithAction = Prisma.ActionLogGetPayload<{ include: typeof includeActionName }>;

function toDto(log: LogWithAction): ActionLogDto {
  const { id, actionId, action, logDate, category, title, content, source, note } = log;
  return { id, actionId, actionName: action.name, logDate: logDate.toISOString().slice(0, 10),
    category, title, content, source, note };
}

function validateLogDate(logDate: string | undefined) {
  if (logDate && logDate > applicationDate()) {
    const message = 'Ngày thực hiện phải từ hôm nay trở về trước.';
    throw new BadRequestException({ statusCode: 400, message, issues: [{ field: 'logDate', message }] });
  }
}

function hasPrismaCode(error: unknown, code: string) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

function logNotFound() {
  return new NotFoundException('Không tìm thấy Action Log.');
}

@Injectable()
export class ActionLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(accountId: string, { actionId, from, to, category, cursor }: ActionLogQuery): Promise<ActionLogList> {
    if (actionId) await this.requireAction(accountId, actionId);
    const where: Prisma.ActionLogWhereInput = { accountId, actionId, category };
    if (from || to) {
      where.logDate = { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined };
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

  async read(accountId: string, id: string): Promise<ActionLogDto> {
    const log = await this.prisma.actionLog.findUnique({ where: { id, accountId }, include: includeActionName });
    if (!log) throw logNotFound();
    return toDto(log);
  }

  async create(accountId: string, input: ActionLogCreate): Promise<{ log: ActionLogDto; created: boolean }> {
    const { clientRequestId, actionId, logDate, category, title, content } = input;
    const source = input.source || null;
    const note = input.note || null;
    validateLogDate(logDate);
    await this.requireAction(accountId, actionId);
    const payloadHash = createHash('sha256')
      .update(JSON.stringify([actionId, logDate, category, title, content, source, note])).digest('hex');

    try {
      const log = await this.prisma.actionLog.create({
        data: {
          accountId, actionId, logDate: new Date(logDate), category, title, content, source, note,
          request: { create: { accountId, clientRequestId, payloadHash } },
        },
        include: includeActionName,
      });
      return { log: toDto(log), created: true };
    } catch (error) {
      if (hasPrismaCode(error, 'P2003')) throw new NotFoundException('Không tìm thấy Action.');
      if (!hasPrismaCode(error, 'P2002')) throw error;

      // The nested write rolls back the losing insert before reading the winning request.
      const request = await this.prisma.actionLogRequest.findUnique({
        where: { accountId_clientRequestId: { accountId, clientRequestId } },
        include: { log: { include: includeActionName } },
      });
      if (!request) throw error;
      if (request.payloadHash !== payloadHash) {
        throw new ConflictException('Mã lần gửi đã được dùng với nội dung khác. Hãy xem lại Action Log đã tạo.');
      }
      if (!request.log) throw new NotFoundException('Action Log của lần gửi này đã bị xóa.');
      return { log: toDto(request.log), created: false };
    }
  }

  async update(accountId: string, id: string, input: ActionLogUpdate): Promise<ActionLogDto> {
    const { logDate, source, note, ...fields } = input;
    validateLogDate(logDate);
    try {
      const log = await this.prisma.actionLog.update({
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
    } catch (error) {
      if (hasPrismaCode(error, 'P2025')) throw logNotFound();
      throw error;
    }
  }

  async remove(accountId: string, id: string): Promise<void> {
    const { count } = await this.prisma.actionLog.deleteMany({ where: { id, accountId } });
    if (!count) throw logNotFound();
  }

  private async requireAction(accountId: string, id: string) {
    const action = await this.prisma.action.findUnique({ where: { id, accountId, kind: 'ACTION' }, select: { id: true } });
    if (!action) throw new NotFoundException('Không tìm thấy Action.');
  }
}
