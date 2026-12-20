import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  COMPLETED_EARLY_STATUS, type ActionCreate, type ActionDto, type ActionFieldDto, type ActionFieldInput,
  type ActionGoalCreate, type ActionGoalDto, type ActionGoalFieldAssign, type ActionGoalUpdate,
  type ActionPlanDto, type ActionPlanImportInput, type ActionPlanImportResultDto, type ActionTargetMap,
  type ActionUpdate,
} from '@jkp/contracts';
import { Prisma, type Action, type ActionTarget } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

interface EarlyCompletionSnapshot {
  autoFinishedDayPeriodId: string | null;
  previousStatuses: Array<{ periodId: string; status: string | null }>;
}

function parseEarlySnapshot(raw: Prisma.JsonValue | null): EarlyCompletionSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { autoFinishedDayPeriodId: null, previousStatuses: [] };
  }
  const obj = raw as Record<string, unknown>;
  const autoFinishedDayPeriodId = typeof obj.autoFinishedDayPeriodId === 'string' ? obj.autoFinishedDayPeriodId : null;
  const previousStatuses = Array.isArray(obj.previousStatuses)
    ? obj.previousStatuses.flatMap(entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
      const item = entry as Record<string, unknown>;
      if (typeof item.periodId !== 'string') return [];
      const status = typeof item.status === 'string' ? item.status : null;
      return [{ periodId: item.periodId, status }];
    })
    : [];
  return { autoFinishedDayPeriodId, previousStatuses };
}

const actionInclude = {
  targets: true,
  blockLinks: {
    orderBy: [{ position: 'asc' as const }, { blockId: 'asc' as const }],
    select: {
      block: { select: { id: true, code: true, name: true } },
    },
  },
} satisfies Prisma.ActionInclude;

type ActionWithRelations = Action & {
  targets: ActionTarget[];
  blockLinks: Array<{ block: { id: string; code: string; name: string } }>;
};

function normalizeLookupKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function toBlockCodeCandidate(raw: string) {
  const ascii = raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return ascii || 'BLOCK';
}

function toActionDto(action: ActionWithRelations): ActionDto {
  const { id, fieldId, name, note, completedEarlyDate, targets, blockLinks } = action;
  const blocks = blockLinks.map(link => link.block);
  const blockIds = blocks.map(block => block.id);
  const blockLabel = blocks.length > 0 ? blocks.map(block => block.code).join(' / ') : null;
  return {
    id,
    fieldId,
    name,
    note,
    blockLabel,
    completedEarlyDate: completedEarlyDate?.toISOString().slice(0, 10) ?? null,
    blockIds,
    blocks,
    targets: Object.fromEntries(targets.map(({ periodType, targetText }) => [periodType, targetText])),
  };
}

function toGoalDto(goal: { id: string; name: string; fields: Array<{ fieldId: string }> }): ActionGoalDto {
  return {
    id: goal.id,
    name: goal.name,
    fieldIds: goal.fields.map(link => link.fieldId),
  };
}

function targetEntries(targets: ActionTargetMap = {}) {
  return Object.entries(targets).map(([periodType, targetText]) => ({
    periodType: periodType as keyof ActionTargetMap,
    targetText,
  }));
}

async function requireField(tx: Prisma.TransactionClient, accountId: string, id: string) {
  const field = await tx.actionField.findUnique({ where: { accountId_id: { accountId, id } }, select: { id: true } });
  if (!field) throw new NotFoundException('Không tìm thấy lĩnh vực.');
}

async function requireFields(tx: Prisma.TransactionClient, accountId: string, fieldIds: string[]) {
  const unique = [...new Set(fieldIds)];
  const fields = await tx.actionField.findMany({
    where: { accountId, id: { in: unique } },
    select: { id: true },
  });
  if (fields.length !== unique.length) throw new NotFoundException('Không tìm thấy lĩnh vực.');
  return unique;
}

function isForeignKeyError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

async function syncActionBlocks(
  tx: Prisma.TransactionClient,
  accountId: string,
  actionId: string,
  blockIds: string[],
): Promise<string | null> {
  const unique = [...new Set(blockIds)];
  let label: string | null = null;
  if (unique.length > 0) {
    const found = await tx.block.findMany({
      where: { accountId, id: { in: unique } },
      select: { id: true, code: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException('Có Block không tồn tại trong danh mục khối.');
    }
    const codeById = new Map(found.map(block => [block.id, block.code]));
    label = unique.map(id => codeById.get(id)!).join(' / ');
  }

  await tx.actionBlock.deleteMany({ where: { accountId, actionId } });
  if (unique.length > 0) {
    await tx.actionBlock.createMany({
      data: unique.map((blockId, position) => ({ accountId, actionId, blockId, position })),
    });
  }
  await tx.action.update({
    where: { accountId_id: { accountId, id: actionId } },
    data: { blockLabel: label },
  });
  return label;
}

async function resolveOrCreateBlockIdsFromLabel(
  tx: Prisma.TransactionClient,
  accountId: string,
  rawLabel: string | null,
  blocksCache: {
    byCode: Map<string, { id: string; code: string; name: string }>;
    byName: Map<string, { id: string; code: string; name: string }>;
  },
): Promise<string[]> {
  if (!rawLabel || !rawLabel.trim()) return [];
  const tokens = rawLabel
    .split(/[/,]+/)
    .map(part => part.trim())
    .filter(Boolean);

  const ids: string[] = [];
  for (const token of tokens) {
    const key = normalizeLookupKey(token);
    const codeCandidate = toBlockCodeCandidate(token);
    const existing = blocksCache.byCode.get(normalizeLookupKey(codeCandidate))
      ?? blocksCache.byCode.get(key)
      ?? blocksCache.byName.get(key);
    if (existing) {
      if (!ids.includes(existing.id)) ids.push(existing.id);
      continue;
    }

    let code = codeCandidate;
    let suffix = 2;
    while (blocksCache.byCode.has(normalizeLookupKey(code))) {
      code = `${codeCandidate.slice(0, 44)}_${suffix}`;
      suffix += 1;
    }
    let name = token;
    let nameSuffix = 2;
    while (blocksCache.byName.has(normalizeLookupKey(name))) {
      name = `${token} (${nameSuffix})`;
      nameSuffix += 1;
    }

    const created = await tx.block.create({
      data: { accountId, code, name, description: null },
      select: { id: true, code: true, name: true },
    });
    blocksCache.byCode.set(normalizeLookupKey(created.code), created);
    blocksCache.byName.set(normalizeLookupKey(created.name), created);
    ids.push(created.id);
  }
  return ids;
}

@Injectable()
export class ActionPlanService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
  ) {}

  async getPlan(accountId: string): Promise<ActionPlanDto> {
    const [fields, goals, actions] = await Promise.all([
      this.prisma.actionField.findMany({
        where: { accountId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true },
      }),
      this.prisma.actionGoal.findMany({
        where: { accountId },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, fields: { select: { fieldId: true } } },
      }),
      this.listActions(accountId),
    ]);
    return {
      fields,
      goals: goals.map(toGoalDto),
      actions,
    };
  }

  async listActions(accountId: string, q?: string): Promise<ActionDto[]> {
    const actions = await this.prisma.action.findMany({
      where: { accountId, kind: 'ACTION', ...(q && { name: { contains: q, mode: 'insensitive' } }) },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: actionInclude,
    });
    return actions.map(toActionDto);
  }

  createField(accountId: string, input: ActionFieldInput): Promise<ActionFieldDto> {
    return this.prisma.actionField.create({
      data: { accountId, ...input, items: { create: { kind: 'FIELD_REVIEW', name: 'Báo cáo tổng hợp' } } },
      select: { id: true, name: true },
    });
  }

  async updateField(accountId: string, id: string, input: ActionFieldInput): Promise<ActionFieldDto> {
    return this.prisma.actionField.update({
      where: { accountId_id: { accountId, id } },
      data: input,
      select: { id: true, name: true },
    }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy lĩnh vực.');
      }
      throw error;
    });
  }

  createGoal(accountId: string, input: ActionGoalCreate): Promise<ActionGoalDto> {
    return this.prisma.$transaction(async tx => {
      const requestedFieldIds = input.fieldIds ?? (input.fieldId ? [input.fieldId] : []);
      const fieldIds = await requireFields(tx, accountId, requestedFieldIds);
      const goal = await tx.actionGoal.create({
        data: {
          accountId,
          name: input.name,
          fields: { create: fieldIds.map(fieldId => ({ fieldId })) },
        },
        select: { id: true, name: true, fields: { select: { fieldId: true } } },
      });
      return toGoalDto(goal);
    });
  }

  async updateGoal(accountId: string, id: string, input: ActionGoalUpdate): Promise<ActionGoalDto> {
    return this.prisma.$transaction(async tx => {
      const existing = await tx.actionGoal.findUnique({
        where: { accountId_id: { accountId, id } },
        select: { id: true, fields: { select: { fieldId: true } } },
      });
      if (!existing) throw new NotFoundException('Không tìm thấy mục tiêu.');

      const nextFieldIdsInput = input.fieldIds ?? (input.fieldId ? [input.fieldId] : undefined);
      if (nextFieldIdsInput) {
        const nextFieldIds = await requireFields(tx, accountId, nextFieldIdsInput);
        const nextSet = new Set(nextFieldIds);
        const currentIds = existing.fields.map(link => link.fieldId);
        const currentSet = new Set(currentIds);

        const toAdd = nextFieldIds.filter(fieldId => !currentSet.has(fieldId));
        const toRemove = currentIds.filter(fieldId => !nextSet.has(fieldId));

        if (toAdd.length > 0) {
          await tx.actionFieldGoal.createMany({
            data: toAdd.map(fieldId => ({ accountId, fieldId, goalId: id })),
            skipDuplicates: true,
          });
        }
        if (toRemove.length > 0) {
          await tx.actionFieldGoal.deleteMany({
            where: { accountId, goalId: id, fieldId: { in: toRemove } },
          });
        }
      }

      const updated = await tx.actionGoal.update({
        where: { accountId_id: { accountId, id } },
        data: input.name !== undefined ? { name: input.name } : {},
        select: { id: true, name: true, fields: { select: { fieldId: true } } },
      });
      return toGoalDto(updated);
    });
  }

  async assignGoalToField(accountId: string, goalId: string, input: ActionGoalFieldAssign): Promise<ActionGoalDto> {
    return this.prisma.$transaction(async tx => {
      const goal = await tx.actionGoal.findUnique({
        where: { accountId_id: { accountId, id: goalId } },
        select: { id: true },
      });
      if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
      await requireField(tx, accountId, input.targetFieldId);

      await tx.actionFieldGoal.upsert({
        where: { accountId_fieldId_goalId: { accountId, fieldId: input.targetFieldId, goalId } },
        create: { accountId, fieldId: input.targetFieldId, goalId },
        update: {},
      });

      if (input.mode === 'MOVE' && input.sourceFieldId && input.sourceFieldId !== input.targetFieldId) {
        await tx.actionFieldGoal.deleteMany({
          where: { accountId, fieldId: input.sourceFieldId, goalId },
        });
      }

      const updated = await tx.actionGoal.findUniqueOrThrow({
        where: { accountId_id: { accountId, id: goalId } },
        select: { id: true, name: true, fields: { select: { fieldId: true } } },
      });
      return toGoalDto(updated);
    });
  }

  async unlinkGoalFromField(accountId: string, goalId: string, fieldId: string) {
    return this.prisma.$transaction(async tx => {
      const goal = await tx.actionGoal.findUnique({
        where: { accountId_id: { accountId, id: goalId } },
        select: { id: true },
      });
      if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
      await requireField(tx, accountId, fieldId);

      await tx.actionFieldGoal.deleteMany({
        where: { accountId, fieldId, goalId },
      });
      const remaining = await tx.actionFieldGoal.count({ where: { accountId, goalId } });
      let goalDeleted = false;
      if (remaining === 0) {
        await tx.actionGoal.delete({ where: { accountId_id: { accountId, id: goalId } } });
        goalDeleted = true;
      }
      return { goalId, fieldId, goalDeleted };
    });
  }

  async createAction(accountId: string, input: ActionCreate): Promise<ActionDto> {
    const { targets, blockIds, ...data } = input;
    return this.prisma.$transaction(async tx => {
      await requireField(tx, accountId, data.fieldId);

      let resolvedBlockIds = blockIds;
      if (resolvedBlockIds === undefined && data.blockLabel) {
        const existingBlocks = await tx.block.findMany({
          where: { accountId },
          select: { id: true, code: true, name: true },
        });
        const cache = {
          byCode: new Map(existingBlocks.map(b => [normalizeLookupKey(b.code), b])),
          byName: new Map(existingBlocks.map(b => [normalizeLookupKey(b.name), b])),
        };
        resolvedBlockIds = await resolveOrCreateBlockIdsFromLabel(tx, accountId, data.blockLabel, cache);
      }

      const created = await tx.action.create({
        data: {
          accountId,
          ...data,
          targets: {
            create: targetEntries(targets).flatMap(({ periodType, targetText }) =>
              targetText == null ? [] : [{ periodType, targetText }]),
          },
        },
        select: { id: true },
      });

      if (resolvedBlockIds !== undefined) {
        await syncActionBlocks(tx, accountId, created.id, resolvedBlockIds);
      }

      const full = await tx.action.findUniqueOrThrow({
        where: { accountId_id: { accountId, id: created.id } },
        include: actionInclude,
      });
      return toActionDto(full);
    });
  }

  async updateAction(accountId: string, id: string, input: ActionUpdate): Promise<ActionDto> {
    const { targets, blockIds, ...data } = input;
    return this.prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw<Pick<Action, 'fieldId'>[]>`
        SELECT "fieldId" FROM "Action"
        WHERE "id" = ${id}::uuid AND "accountId" = ${accountId}::uuid AND "kind" = 'ACTION'
        FOR UPDATE`;
      if (!current) throw new NotFoundException('Không tìm thấy Action.');
      if (data.fieldId !== undefined) await requireField(tx, accountId, data.fieldId);

      const entries = targetEntries(targets);
      await tx.action.update({
        where: { accountId_id: { accountId, id } },
        data: {
          ...data,
          targets: {
            deleteMany: entries.filter(entry => entry.targetText === null).map(({ periodType }) => ({ periodType })),
            upsert: entries.flatMap(({ periodType, targetText }) => targetText == null ? [] : [{
              where: { actionId_periodType: { actionId: id, periodType } },
              create: { periodType, targetText },
              update: { targetText },
            }]),
          },
        },
      });

      if (blockIds !== undefined) {
        await syncActionBlocks(tx, accountId, id, blockIds);
      } else if (data.blockLabel !== undefined) {
        const existingBlocks = await tx.block.findMany({
          where: { accountId },
          select: { id: true, code: true, name: true },
        });
        const cache = {
          byCode: new Map(existingBlocks.map(b => [normalizeLookupKey(b.code), b])),
          byName: new Map(existingBlocks.map(b => [normalizeLookupKey(b.name), b])),
        };
        const resolved = await resolveOrCreateBlockIdsFromLabel(tx, accountId, data.blockLabel, cache);
        await syncActionBlocks(tx, accountId, id, resolved);
      }

      const full = await tx.action.findUniqueOrThrow({
        where: { accountId_id: { accountId, id } },
        include: actionInclude,
      });
      return toActionDto(full);
    });
  }

  async deleteField(accountId: string, id: string): Promise<{ id: string }> {
    try {
      await this.prisma.$transaction(async tx => {
        await tx.actionField.delete({
          where: { accountId_id: { accountId, id } },
        });
        await tx.actionGoal.deleteMany({
          where: { accountId, fields: { none: {} } },
        });
      });
      return { id };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy lĩnh vực.');
      }
      if (isForeignKeyError(error)) {
        throw new BadRequestException('Không thể xóa lĩnh vực có Action đã ghi Action Log.');
      }
      throw error;
    }
  }

  async deleteGoal(accountId: string, id: string): Promise<{ id: string }> {
    return this.prisma.$transaction(async tx => {
      const goal = await tx.actionGoal.findUnique({ where: { accountId_id: { accountId, id } }, select: { id: true } });
      if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
      await tx.actionGoal.delete({ where: { accountId_id: { accountId, id } } });
      return { id };
    });
  }

  async deleteAction(accountId: string, id: string): Promise<{ id: string }> {
    try {
      return await this.prisma.$transaction(async tx => {
        const action = await tx.action.findFirst({
          where: { accountId, id, kind: 'ACTION' },
          select: { id: true },
        });
        if (!action) throw new NotFoundException('Không tìm thấy Action.');
        await tx.action.delete({ where: { accountId_id: { accountId, id } } });
        return { id };
      });
    } catch (error) {
      if (isForeignKeyError(error)) {
        throw new BadRequestException('Không thể xóa Action đã ghi Action Log.');
      }
      throw error;
    }
  }

  async completeEarly(accountId: string, id: string): Promise<ActionDto> {
    return this.prisma.$transaction(async tx => {
      const action = await tx.action.findFirst({
        where: { accountId, id, kind: 'ACTION' },
        select: { id: true, completedEarlyDate: true },
      });
      if (!action) throw new NotFoundException('Không tìm thấy Action.');

      if (action.completedEarlyDate) {
        const existing = await tx.action.findUniqueOrThrow({
          where: { accountId_id: { accountId, id } },
          include: actionInclude,
        });
        return toActionDto(existing);
      }

      const today = await this.preferences.getToday(accountId, new Date(), tx);
      const todayDate = new Date(today);

      await tx.trackingStatus.upsert({
        where: { accountId_code: { accountId, code: 'FINISHED' } },
        create: { accountId, code: 'FINISHED', label: 'Hoàn thành', color: 'emerald', position: 0 },
        update: {},
      });
      await tx.trackingStatus.upsert({
        where: { accountId_code: { accountId, code: COMPLETED_EARLY_STATUS } },
        create: { accountId, code: COMPLETED_EARLY_STATUS, label: 'Hoàn thành sớm', color: 'teal', position: 99 },
        update: {},
      });

      const periods = await tx.planPeriod.findMany({
        where: { accountId, endDate: { gte: todayDate } },
        select: { id: true, periodType: true, startDate: true, endDate: true },
      });

      const todayDayPeriod = periods.find(
        period => period.periodType === 'DAY' && period.startDate.getTime() === todayDate.getTime(),
      );
      const earlyPeriods = periods.filter(period => (
        period.periodType === 'DAY'
          ? period.startDate > todayDate
          : period.endDate >= todayDate
      ));

      const relevantPeriodIds = [
        ...(todayDayPeriod ? [todayDayPeriod.id] : []),
        ...earlyPeriods.map(period => period.id),
      ];

      const existingStatuses = relevantPeriodIds.length > 0
        ? await tx.actionPeriodStatus.findMany({
          where: { accountId, actionId: id, periodId: { in: relevantPeriodIds } },
          select: { periodId: true, status: true },
        })
        : [];
      const existingByPeriodId = new Map(existingStatuses.map(entry => [entry.periodId, entry.status]));

      let autoFinishedDayPeriodId: string | null = null;
      if (todayDayPeriod && !existingByPeriodId.has(todayDayPeriod.id)) {
        await tx.actionPeriodStatus.create({
          data: { accountId, actionId: id, periodId: todayDayPeriod.id, status: 'FINISHED' },
        });
        autoFinishedDayPeriodId = todayDayPeriod.id;
      }

      const previousStatuses: EarlyCompletionSnapshot['previousStatuses'] = [];
      const earlyPeriodIds = earlyPeriods.map(period => period.id);
      for (const periodId of earlyPeriodIds) {
        const previous = existingByPeriodId.get(periodId) ?? null;
        if (previous !== COMPLETED_EARLY_STATUS) {
          previousStatuses.push({ periodId, status: previous });
        }
      }

      if (earlyPeriodIds.length > 0) {
        await tx.actionPeriodStatus.deleteMany({
          where: { accountId, actionId: id, periodId: { in: earlyPeriodIds } },
        });
        await tx.actionPeriodStatus.createMany({
          data: earlyPeriodIds.map(periodId => ({
            accountId,
            actionId: id,
            periodId,
            status: COMPLETED_EARLY_STATUS,
          })),
          skipDuplicates: true,
        });
      }

      const snapshot: EarlyCompletionSnapshot = { autoFinishedDayPeriodId, previousStatuses };
      const updated = await tx.action.update({
        where: { accountId_id: { accountId, id } },
        data: {
          completedEarlyDate: todayDate,
          completedEarlySnapshot: snapshot as unknown as Prisma.InputJsonValue,
        },
        include: actionInclude,
      });
      return toActionDto(updated);
    }, { timeout: 30_000 });
  }

  async undoCompleteEarly(accountId: string, id: string): Promise<ActionDto> {
    return this.prisma.$transaction(async tx => {
      const action = await tx.action.findFirst({
        where: { accountId, id, kind: 'ACTION' },
        select: { id: true, completedEarlyDate: true, completedEarlySnapshot: true },
      });
      if (!action) throw new NotFoundException('Không tìm thấy Action.');

      const snapshot = parseEarlySnapshot(action.completedEarlySnapshot);

      await tx.actionPeriodStatus.deleteMany({
        where: { accountId, actionId: id, status: COMPLETED_EARLY_STATUS },
      });

      if (snapshot.autoFinishedDayPeriodId) {
        await tx.actionPeriodStatus.deleteMany({
          where: {
            accountId,
            actionId: id,
            periodId: snapshot.autoFinishedDayPeriodId,
            status: 'FINISHED',
          },
        });
      }

      const toRestore = snapshot.previousStatuses.filter(
        (entry): entry is { periodId: string; status: string } => Boolean(entry.status && entry.status !== COMPLETED_EARLY_STATUS),
      );
      if (toRestore.length > 0) {
        const [validPeriods, validStatuses] = await Promise.all([
          tx.planPeriod.findMany({
            where: { accountId, id: { in: toRestore.map(entry => entry.periodId) } },
            select: { id: true },
          }),
          tx.trackingStatus.findMany({
            where: { accountId, code: { in: [...new Set(toRestore.map(entry => entry.status))] } },
            select: { code: true },
          }),
        ]);
        const periodSet = new Set(validPeriods.map(p => p.id));
        const statusSet = new Set(validStatuses.map(s => s.code));
        const restorable = toRestore.filter(entry => periodSet.has(entry.periodId) && statusSet.has(entry.status));
        if (restorable.length > 0) {
          await tx.actionPeriodStatus.createMany({
            data: restorable.map(entry => ({
              accountId,
              actionId: id,
              periodId: entry.periodId,
              status: entry.status,
            })),
            skipDuplicates: true,
          });
        }
      }

      const updated = await tx.action.update({
        where: { accountId_id: { accountId, id } },
        data: {
          completedEarlyDate: null,
          completedEarlySnapshot: Prisma.DbNull,
        },
        include: actionInclude,
      });
      return toActionDto(updated);
    }, { timeout: 30_000 });
  }

  async importPlan(accountId: string, input: ActionPlanImportInput): Promise<ActionPlanImportResultDto> {
    const summary = { fieldsCreated: 0, goalsCreated: 0, actionsCreated: 0, actionsUpdated: 0 };

    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
      const [existingFields, existingGoals, existingActions, existingBlocks] = await Promise.all([
        tx.actionField.findMany({ where: { accountId }, select: { id: true, name: true } }),
        tx.actionGoal.findMany({
          where: { accountId },
          select: { id: true, name: true, fields: { select: { fieldId: true } } },
        }),
        tx.action.findMany({ where: { accountId, kind: 'ACTION' }, select: { id: true, fieldId: true, name: true } }),
        tx.block.findMany({ where: { accountId }, select: { id: true, code: true, name: true } }),
      ]);

      const fieldByKey = new Map(existingFields.map(field => [normalizeLookupKey(field.name), field]));
      const goalByNameKey = new Map(existingGoals.map(goal => [
        normalizeLookupKey(goal.name),
        { id: goal.id, name: goal.name, fieldSet: new Set(goal.fields.map(link => link.fieldId)) },
      ]));
      const actionByKey = new Map(existingActions.map(action => [`${action.fieldId}::${normalizeLookupKey(action.name)}`, action]));
      const blocksCache = {
        byCode: new Map(existingBlocks.map(b => [normalizeLookupKey(b.code), b])),
        byName: new Map(existingBlocks.map(b => [normalizeLookupKey(b.name), b])),
      };

      for (const row of input.items) {
        const fieldKey = normalizeLookupKey(row.fieldName);
        let field = fieldByKey.get(fieldKey);
        if (!field) {
          field = await tx.actionField.create({
            data: {
              accountId,
              name: row.fieldName,
              items: { create: { kind: 'FIELD_REVIEW', name: 'Báo cáo tổng hợp' } },
            },
            select: { id: true, name: true },
          });
          fieldByKey.set(fieldKey, field);
          summary.fieldsCreated += 1;
        }

        const goalNames = row.goalName?.split(/(?:\r\n?|\n)(?=[ \t]*-(?:[ \t]|\r|\n|$))/)
          .map(goal => goal.trim().replace(/^-(?:[ \t]+|$)/, '').trim())
          .filter(Boolean) ?? [];
        for (const goalName of goalNames) {
          const goalKey = normalizeLookupKey(goalName);
          let goal = goalByNameKey.get(goalKey);
          if (!goal) {
            const createdGoal = await tx.actionGoal.create({
              data: {
                accountId,
                name: goalName,
                fields: { create: { fieldId: field.id } },
              },
              select: { id: true, name: true },
            });
            goal = { id: createdGoal.id, name: createdGoal.name, fieldSet: new Set([field.id]) };
            goalByNameKey.set(goalKey, goal);
            summary.goalsCreated += 1;
          } else if (!goal.fieldSet.has(field.id)) {
            await tx.actionFieldGoal.create({
              data: { accountId, fieldId: field.id, goalId: goal.id },
            });
            goal.fieldSet.add(field.id);
          }
        }

        if (!row.name) continue;

        const actionKey = `${field.id}::${normalizeLookupKey(row.name)}`;
        const existingAction = actionByKey.get(actionKey);
        const entries = targetEntries(row.targets);

        let actionId: string;
        if (existingAction) {
          actionId = existingAction.id;
          await tx.action.update({
            where: { accountId_id: { accountId, id: actionId } },
            data: {
              name: row.name,
              ...(row.note !== undefined ? { note: row.note } : {}),
              ...(entries.length > 0 ? {
                targets: {
                  deleteMany: entries.filter(entry => entry.targetText === null).map(({ periodType }) => ({ periodType })),
                  upsert: entries.flatMap(({ periodType, targetText }) => targetText == null ? [] : [{
                    where: { actionId_periodType: { actionId, periodType } },
                    create: { periodType, targetText },
                    update: { targetText },
                  }]),
                },
              } : {}),
            },
          });
          summary.actionsUpdated += 1;
        } else {
          const created = await tx.action.create({
            data: {
              accountId,
              fieldId: field.id,
              name: row.name,
              note: row.note ?? null,
              blockLabel: null,
              targets: {
                create: entries.flatMap(({ periodType, targetText }) =>
                  targetText == null ? [] : [{ periodType, targetText }]),
              },
            },
            select: { id: true, fieldId: true, name: true },
          });
          actionId = created.id;
          actionByKey.set(actionKey, created);
          summary.actionsCreated += 1;
        }

        if (row.blockLabel !== undefined) {
          const resolvedBlockIds = await resolveOrCreateBlockIdsFromLabel(tx, accountId, row.blockLabel, blocksCache);
          await syncActionBlocks(tx, accountId, actionId, resolvedBlockIds);
        }
      }
    }, { timeout: 30_000 });

    return { plan: await this.getPlan(accountId), summary };
  }
}
