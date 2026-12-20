import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  actionLogPageSize, type ActionLogCreate, type ActionLogDto, type ActionLogList, type ActionLogProjects,
  type ActionLogQuery, type ActionLogRegistration, type ActionLogReportSummary, type ActionLogUnlinkScope,
  type ActionLogUpdate,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { FeaturePolicyService } from '../feature-control/feature-policy.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const logInclude = { action: { select: { name: true } }, customValues: true } as const;
type LogWithAction = Prisma.ActionLogGetPayload<{ include: typeof logInclude }>;
const registrationInclude = {
  action: { select: { name: true } },
  fields: { select: { id: true, label: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  quarterLinks: {
    select: {
      quarterProjectId: true,
      quarterProject: { select: { quarterPeriod: { select: { startDate: true } } } },
    },
    orderBy: [{ quarterProject: { quarterPeriod: { startDate: 'asc' } } }, { quarterProjectId: 'asc' }],
  },
} as const satisfies Prisma.ActionLogRegistrationInclude;

function toRegistrationDto(
  registration: Prisma.ActionLogRegistrationGetPayload<{ include: typeof registrationInclude }>,
): ActionLogRegistration {
  const { actionId, action, quarterProjectId, fields, quarterLinks } = registration;
  return {
    actionId,
    actionName: action.name,
    quarterProjectId,
    quarterProjectIds: quarterLinks.map(link => link.quarterProjectId),
    fields,
  };
}

function logDateRange(from?: string, to?: string) {
  return { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined };
}

function toDto(log: LogWithAction): ActionLogDto {
  const { id, actionId, action, logDate, category, title, content, source, note, quarterProjectId, customValues } = log;
  return {
    id, actionId, actionName: action.name, logDate: logDate.toISOString().slice(0, 10),
    category, title, content, source, note, quarterProjectId,
    customValues: Object.fromEntries(customValues.map(cell => [cell.fieldId, cell.value])),
  };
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

  async listRegistrations(accountId: string, quarterProjectId?: string): Promise<ActionLogRegistration[]> {
    await this.features.assertActionLogReadable();
    const registrations = await this.prisma.actionLogRegistration.findMany({
      where: {
        accountId,
        quarterLinks: quarterProjectId ? { some: { quarterProjectId } } : { some: {} },
      },
      include: registrationInclude,
      orderBy: [{ action: { name: 'asc' } }, { actionId: 'asc' }],
    });
    return registrations.map(toRegistrationDto);
  }

  async listProjects(accountId: string): Promise<ActionLogProjects> {
    await this.features.assertActionLogReadable();
    const today = new Date(await this.preferences.getToday(accountId));
    const projects = await this.prisma.quarterProject.findMany({
      where: { accountId },
      orderBy: [{ quarterPeriod: { startDate: 'asc' } }, { planPeriodId: { sort: 'asc', nulls: 'last' } },
        { codeNormalized: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        planPeriodId: true,
        quarterPeriod: { select: { label: true, startDate: true, endDate: true } },
      },
    });
    const items = projects.map(({ id, name, planPeriodId, quarterPeriod }) => ({
      id,
      name,
      planPeriodId,
      quarterLabel: quarterPeriod.label,
      startDate: quarterPeriod.startDate.toISOString().slice(0, 10),
      endDate: quarterPeriod.endDate.toISOString().slice(0, 10),
    }));
    const currentProjectId = projects.find(({ quarterPeriod }) =>
      quarterPeriod.startDate <= today && quarterPeriod.endDate >= today)?.id ?? null;
    return { currentProjectId, items };
  }

  async register(accountId: string, actionId: string, quarterProjectId?: string): Promise<ActionLogRegistration> {
    return this.features.withActionLogWrite(async tx => {
      await this.requireAction(tx, accountId, actionId);
      const anchorProject = await this.resolveProjectEntity(tx, accountId, quarterProjectId);

      // By default, link this Action to ALL quarters (up to 12) in the same 3-year plan.
      const targetProjects = anchorProject.planPeriodId
        ? await tx.quarterProject.findMany({
          where: { accountId, planPeriodId: anchorProject.planPeriodId },
          select: { id: true },
        })
        : [{ id: anchorProject.id }];

      await tx.actionLogRegistration.upsert({
        where: { accountId_actionId: { accountId, actionId } },
        create: { actionId, accountId, quarterProjectId: anchorProject.id },
        update: { quarterProjectId: anchorProject.id },
      });

      await tx.actionLogQuarterLink.createMany({
        data: targetProjects.map(project => ({
          accountId,
          actionId,
          quarterProjectId: project.id,
        })),
        skipDuplicates: true,
      });

      const registration = await tx.actionLogRegistration.findUniqueOrThrow({
        where: { accountId_actionId: { accountId, actionId } },
        include: registrationInclude,
      });
      return toRegistrationDto(registration);
    });
  }

  async unregister(
    accountId: string,
    actionId: string,
    quarterProjectId: string,
    scope: ActionLogUnlinkScope,
  ): Promise<{ actionId: string; removedQuarterProjectIds: string[]; remainingQuarterProjectIds: string[] }> {
    return this.features.withActionLogWrite(async tx => {
      await this.requireRegistration(tx, accountId, actionId);
      const currentProject = await tx.quarterProject.findUnique({
        where: { id: quarterProjectId, accountId },
        select: {
          id: true,
          planPeriodId: true,
          quarterPeriod: { select: { startDate: true } },
        },
      });
      if (!currentProject) throw new NotFoundException('Không tìm thấy dự án quý.');

      let targetIds = [currentProject.id];
      if (scope === 'FROM_CURRENT_TO_END') {
        const following = await tx.quarterProject.findMany({
          where: {
            accountId,
            ...(currentProject.planPeriodId
              ? { planPeriodId: currentProject.planPeriodId }
              : { id: currentProject.id }),
            quarterPeriod: { startDate: { gte: currentProject.quarterPeriod.startDate } },
          },
          select: { id: true },
        });
        targetIds = following.map(project => project.id);
      }

      await tx.actionLogQuarterLink.deleteMany({
        where: { accountId, actionId, quarterProjectId: { in: targetIds } },
      });

      const remainingLinks = await tx.actionLogQuarterLink.findMany({
        where: { accountId, actionId },
        select: { quarterProjectId: true },
        orderBy: [{ quarterProject: { quarterPeriod: { startDate: 'asc' } } }, { quarterProjectId: 'asc' }],
      });
      const remainingQuarterProjectIds = remainingLinks.map(link => link.quarterProjectId);

      await tx.actionLogRegistration.update({
        where: { accountId_actionId: { accountId, actionId } },
        data: { quarterProjectId: remainingQuarterProjectIds[0] ?? null },
      });

      return { actionId, removedQuarterProjectIds: targetIds, remainingQuarterProjectIds };
    });
  }

  async addField(accountId: string, actionId: string, label: string) {
    return this.features.withActionLogWrite(async tx => {
      await this.requireRegistration(tx, accountId, actionId);
      return tx.actionLogCustomField.create({ data: { actionId, label }, select: { id: true, label: true } });
    });
  }

  async list(accountId: string, { actionId, quarterProjectId, from, to, category, cursor, all }: ActionLogQuery): Promise<ActionLogList> {
    await this.features.assertActionLogReadable();
    if (actionId) await this.requireRegistration(this.prisma, accountId, actionId);
    const where: Prisma.ActionLogWhereInput = { accountId, actionId, category };
    if (quarterProjectId && !from && !to) {
      where.quarterProjectId = quarterProjectId;
    }
    if (from || to) {
      where.logDate = logDateRange(from, to);
    }
    const fetchAll = all === 'true' || all === '1';
    if (cursor && !fetchAll) {
      const [date, timestamp, id] = cursor.split('~');
      const logDate = new Date(date);
      const createdAt = new Date(timestamp);
      where.OR = [
        { logDate: { lt: logDate } },
        { logDate, createdAt: { lt: createdAt } },
        { logDate, createdAt, id: { lt: id } },
      ];
    }
    const limit = fetchAll ? 500 : actionLogPageSize;
    const rows = await this.prisma.actionLog.findMany({
      where,
      include: logInclude,
      take: limit + 1,
      orderBy: [{ logDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    const items = rows.slice(0, limit).map(toDto);
    const last = rows[limit - 1];
    const nextCursor: ActionLogList['nextCursor'] = !fetchAll && rows.length > limit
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
    const log = await this.prisma.actionLog.findUnique({ where: { id, accountId }, include: logInclude });
    if (!log) throw logNotFound();
    return toDto(log);
  }

  async create(accountId: string, input: ActionLogCreate): Promise<{ log: ActionLogDto; created: boolean }> {
    const { clientRequestId, actionId, quarterProjectId: requestedProjectId, logDate, category, title = '', content = '', customCell } = input;
    const source = input.source || null;
    const note = input.note || null;
    const payload = [actionId, requestedProjectId, logDate, category, title, content, source, note];
    const payloadHash = createHash('sha256').update(JSON.stringify(customCell ? [...payload, customCell] : payload)).digest('hex');

    try {
      return await this.features.withActionLogWrite(async tx => {
        const today = await this.preferences.getToday(accountId, new Date(), tx);
        if (logDate && logDate > today) {
          const replay = await this.replay(tx, accountId, clientRequestId, payloadHash, { exactPayload: true });
          if (replay) return replay;
          throw futureLogDate();
        }
        const registration = await this.requireRegistration(tx, accountId, actionId);
        const replay = await this.replay(tx, accountId, clientRequestId, payloadHash);
        if (replay) return replay;
        const quarterProjectId = requestedProjectId
          ? (await this.resolveProjectEntity(tx, accountId, requestedProjectId)).id
          : (registration.quarterProjectId ?? (await this.resolveProjectEntity(tx, accountId)).id);
        if (customCell) await this.requireCustomField(tx, actionId, customCell.fieldId);
        const log = await tx.actionLog.create({
          data: {
            accountId, actionId, quarterProjectId, logDate: new Date(logDate ?? today), category, title, content, source, note,
            customValues: customCell ? { create: customCell } : undefined,
            request: { create: { accountId, clientRequestId, payloadHash } },
          },
          include: logInclude,
        });
        return { log: toDto(log), created: true };
      });
    } catch (error) {
      if (hasPrismaCode(error, 'P2003')) throw new NotFoundException('Không tìm thấy Action.');
      if (!hasPrismaCode(error, 'P2002')) throw error;

      return this.features.withActionLogWrite(async tx => {
        const replay = await this.replay(tx, accountId, clientRequestId, payloadHash);
        if (!replay) throw error;
        return replay;
      });
    }
  }

  async update(accountId: string, id: string, input: ActionLogUpdate): Promise<ActionLogDto> {
    const { logDate, source, note, customCell, quarterProjectId, ...fields } = input;
    try {
      return await this.features.withActionLogWrite(async tx => {
        if (logDate && logDate > await this.preferences.getToday(accountId, new Date(), tx)) throw futureLogDate();
        if (quarterProjectId) await this.resolveProjectEntity(tx, accountId, quarterProjectId);
        if (customCell) {
          const row = await tx.actionLog.findUnique({ where: { id, accountId }, select: { actionId: true } });
          if (!row) throw logNotFound();
          await this.requireCustomField(tx, row.actionId, customCell.fieldId);
        }
        const log = await tx.actionLog.update({
          where: { id, accountId },
          data: {
            ...fields,
            quarterProjectId,
            logDate: logDate === undefined ? undefined : new Date(logDate),
            source: source === '' ? null : source,
            note: note === '' ? null : note,
            customValues: customCell ? { upsert: {
              where: { logId_fieldId: { logId: id, fieldId: customCell.fieldId } },
              create: customCell, update: { value: customCell.value },
            } } : undefined,
          },
          include: logInclude,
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
      include: { log: { include: logInclude } },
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

  private async requireRegistration(db: Prisma.TransactionClient, accountId: string, actionId: string) {
    const registration = await db.actionLogRegistration.findUnique({ where: { accountId, actionId } });
    if (!registration) throw new NotFoundException('Action chưa được liên kết với Action Log.');
    return registration;
  }

  private async requireCustomField(db: Prisma.TransactionClient, actionId: string, fieldId: string) {
    if (!await db.actionLogCustomField.findUnique({ where: { id: fieldId, actionId }, select: { id: true } })) {
      throw new NotFoundException('Không tìm thấy trường của Action Log.');
    }
  }

  private async resolveProjectEntity(tx: Prisma.TransactionClient, accountId: string, id?: string) {
    if (id) {
      const owned = await tx.quarterProject.findUnique({
        where: { id, accountId },
        select: { id: true, planPeriodId: true },
      });
      if (!owned) throw new NotFoundException('Không tìm thấy dự án quý.');
      return owned;
    }
    const today = new Date(await this.preferences.getToday(accountId, new Date(), tx));
    const current = await tx.quarterProject.findFirst({
      where: { accountId, quarterPeriod: { startDate: { lte: today }, endDate: { gte: today } } },
      orderBy: [{ quarterPeriod: { startDate: 'desc' } }, { planPeriodId: { sort: 'asc', nulls: 'last' } },
        { codeNormalized: 'asc' }, { id: 'asc' }],
      select: { id: true, planPeriodId: true },
    });
    if (current) return current;

    const latestScheduled = await tx.quarterProject.findFirst({
      where: { accountId, planPeriodId: { not: null } },
      orderBy: [{ quarterPeriod: { startDate: 'asc' } }, { id: 'asc' }],
      select: { id: true, planPeriodId: true },
    });
    if (latestScheduled) return latestScheduled;

    throw new BadRequestException({
      statusCode: 400, code: 'QUARTER_PROJECT_REQUIRED', message: 'Chọn dự án quý để liên kết với Action Log.',
    });
  }
}
