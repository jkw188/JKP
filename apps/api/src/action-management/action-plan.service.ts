import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ActionCreate, type ActionDto, type ActionFieldDto, type ActionFieldInput, type ActionGoalCreate,
  type ActionGoalDto, type ActionGoalUpdate, type ActionPlanDto, type ActionPlanImportInput,
  type ActionPlanImportResultDto, type ActionTargetMap, type ActionUpdate,
} from '@jkp/contracts';
import { Prisma, type Action, type ActionTarget } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

function normalizeLookupKey(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function toActionDto(action: Action & { targets: ActionTarget[] }): ActionDto {
  const { id, fieldId, goalId, name, note, blockLabel, targets } = action;
  return {
    id, fieldId, goalId, name, note, blockLabel,
    targets: Object.fromEntries(targets.map(({ periodType, targetText }) => [periodType, targetText])),
  };
}

function targetEntries(targets: ActionTargetMap = {}) {
  return Object.entries(targets).map(([periodType, targetText]) => ({
    periodType: periodType as keyof ActionTargetMap, targetText,
  }));
}

async function requireField(tx: Prisma.TransactionClient, accountId: string, id: string) {
  const field = await tx.actionField.findUnique({ where: { accountId_id: { accountId, id } }, select: { id: true } });
  if (!field) throw new NotFoundException('Không tìm thấy lĩnh vực.');
}

async function checkGoal(tx: Prisma.TransactionClient, accountId: string, fieldId: string, id?: string | null) {
  if (!id) return;
  const goal = await tx.actionGoal.findUnique({ where: { id, accountId }, select: { fieldId: true } });
  if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
  if (goal.fieldId !== fieldId) throw goalFieldError();
}

function goalFieldError() {
  return new BadRequestException('Mục tiêu phải thuộc cùng lĩnh vực với Action.');
}

function isForeignKeyError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003';
}

@Injectable()
export class ActionPlanService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlan(accountId: string): Promise<ActionPlanDto> {
    const [fields, goals, actions] = await Promise.all([
      this.prisma.actionField.findMany({
        where: { accountId }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true },
      }),
      this.prisma.actionGoal.findMany({
        where: { accountId }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, fieldId: true },
      }),
      this.listActions(accountId),
    ]);
    return { fields, goals, actions };
  }

  async listActions(accountId: string, q?: string): Promise<ActionDto[]> {
    const actions = await this.prisma.action.findMany({
      where: { accountId, kind: 'ACTION', ...(q && { name: { contains: q, mode: 'insensitive' } }) },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { targets: true },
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
      where: { accountId_id: { accountId, id } }, data: input, select: { id: true, name: true },
    }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy lĩnh vực.');
      }
      throw error;
    });
  }

  createGoal(accountId: string, input: ActionGoalCreate): Promise<ActionGoalDto> {
    return this.prisma.$transaction(async tx => {
      await requireField(tx, accountId, input.fieldId);
      return tx.actionGoal.create({ data: { accountId, ...input }, select: { id: true, fieldId: true, name: true } });
    });
  }

  async updateGoal(accountId: string, id: string, input: ActionGoalUpdate): Promise<ActionGoalDto> {
    try {
      return await this.prisma.$transaction(async tx => {
        const where = { id, accountId };
        const goal = await tx.actionGoal.findUnique({ where, select: { id: true } });
        if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
        if (input.fieldId !== undefined) await requireField(tx, accountId, input.fieldId);
        return tx.actionGoal.update({ where, data: input, select: { id: true, fieldId: true, name: true } });
      });
    } catch (error) {
      if (isForeignKeyError(error)) {
        throw new BadRequestException('Hãy bỏ liên kết các Action trước khi chuyển lĩnh vực của mục tiêu.');
      }
      throw error;
    }
  }

  async createAction(accountId: string, input: ActionCreate): Promise<ActionDto> {
    const { targets, ...data } = input;
    try {
      return await this.prisma.$transaction(async tx => {
        await requireField(tx, accountId, data.fieldId);
        await checkGoal(tx, accountId, data.fieldId, data.goalId);
        const action = await tx.action.create({
          data: {
            accountId, ...data,
            targets: { create: targetEntries(targets).flatMap(({ periodType, targetText }) =>
              targetText == null ? [] : [{ periodType, targetText }]) },
          },
          include: { targets: true },
        });
        return toActionDto(action);
      });
    } catch (error) {
      if (isForeignKeyError(error)) throw goalFieldError();
      throw error;
    }
  }

  async updateAction(accountId: string, id: string, input: ActionUpdate): Promise<ActionDto> {
    const { targets, ...data } = input;
    try {
      return await this.prisma.$transaction(async tx => {
        // Serialize partial edits before resolving omitted field and goal IDs.
        const [current] = await tx.$queryRaw<Pick<Action, 'fieldId' | 'goalId'>[]>`
          SELECT "fieldId", "goalId" FROM "Action"
          WHERE "id" = ${id}::uuid AND "accountId" = ${accountId}::uuid AND "kind" = 'ACTION'
          FOR UPDATE`;
        if (!current) throw new NotFoundException('Không tìm thấy Action.');
        const fieldId = data.fieldId ?? current.fieldId;
        const goalId = data.goalId === undefined ? current.goalId : data.goalId;
        if (data.fieldId !== undefined) await requireField(tx, accountId, fieldId);
        if (data.fieldId !== undefined || data.goalId !== undefined) await checkGoal(tx, accountId, fieldId, goalId);

        const entries = targetEntries(targets);
        const action = await tx.action.update({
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
          include: { targets: true },
        });
        return toActionDto(action);
      });
    } catch (error) {
      if (isForeignKeyError(error)) throw goalFieldError();
      throw error;
    }
  }

  async deleteField(accountId: string, id: string): Promise<{ id: string }> {
    try {
      await this.prisma.actionField.delete({
        where: { accountId_id: { accountId, id } },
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
      const goal = await tx.actionGoal.findUnique({ where: { id, accountId }, select: { id: true } });
      if (!goal) throw new NotFoundException('Không tìm thấy mục tiêu.');
      await tx.action.updateMany({
        where: { accountId, goalId: id },
        data: { goalId: null },
      });
      await tx.actionGoal.delete({ where: { id } });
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

  async importPlan(accountId: string, input: ActionPlanImportInput): Promise<ActionPlanImportResultDto> {
    const summary = { fieldsCreated: 0, goalsCreated: 0, actionsCreated: 0, actionsUpdated: 0 };

    await this.prisma.$transaction(async tx => {
      const [existingFields, existingGoals, existingActions] = await Promise.all([
        tx.actionField.findMany({ where: { accountId }, select: { id: true, name: true } }),
        tx.actionGoal.findMany({ where: { accountId }, select: { id: true, fieldId: true, name: true } }),
        tx.action.findMany({ where: { accountId, kind: 'ACTION' }, select: { id: true, fieldId: true, name: true } }),
      ]);

      const fieldByKey = new Map(existingFields.map(field => [normalizeLookupKey(field.name), field]));
      const goalByKey = new Map(existingGoals.map(goal => [`${goal.fieldId}::${normalizeLookupKey(goal.name)}`, goal]));
      const actionByKey = new Map(existingActions.map(action => [`${action.fieldId}::${normalizeLookupKey(action.name)}`, action]));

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

        let goalId: string | null | undefined;
        if (row.goalName !== undefined) {
          if (row.goalName === null) {
            goalId = null;
          } else {
            const goalKey = `${field.id}::${normalizeLookupKey(row.goalName)}`;
            let goal = goalByKey.get(goalKey);
            if (!goal) {
              goal = await tx.actionGoal.create({
                data: { accountId, fieldId: field.id, name: row.goalName },
                select: { id: true, fieldId: true, name: true },
              });
              goalByKey.set(goalKey, goal);
              summary.goalsCreated += 1;
            }
            goalId = goal.id;
          }
        }

        const actionKey = `${field.id}::${normalizeLookupKey(row.name)}`;
        const existingAction = actionByKey.get(actionKey);
        const entries = targetEntries(row.targets);

        if (existingAction) {
          await tx.action.update({
            where: { accountId_id: { accountId, id: existingAction.id } },
            data: {
              name: row.name,
              ...(goalId !== undefined ? { goalId } : {}),
              ...(row.note !== undefined ? { note: row.note } : {}),
              ...(row.blockLabel !== undefined ? { blockLabel: row.blockLabel } : {}),
              ...(entries.length > 0 ? {
                targets: {
                  deleteMany: entries.filter(entry => entry.targetText === null).map(({ periodType }) => ({ periodType })),
                  upsert: entries.flatMap(({ periodType, targetText }) => targetText == null ? [] : [{
                    where: { actionId_periodType: { actionId: existingAction.id, periodType } },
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
              goalId: goalId ?? null,
              name: row.name,
              note: row.note ?? null,
              blockLabel: row.blockLabel ?? null,
              targets: {
                create: entries.flatMap(({ periodType, targetText }) =>
                  targetText == null ? [] : [{ periodType, targetText }]),
              },
            },
            select: { id: true, fieldId: true, name: true },
          });
          actionByKey.set(actionKey, created);
          summary.actionsCreated += 1;
        }
      }
    }, { timeout: 30_000 });

    return { plan: await this.getPlan(accountId), summary };
  }
}
