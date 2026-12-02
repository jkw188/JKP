import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ActionCreate, type ActionDto, type ActionFieldDto, type ActionFieldInput, type ActionGoalCreate,
  type ActionGoalDto, type ActionGoalUpdate, type ActionPlanDto, type ActionTargetMap, type ActionUpdate,
} from '@jkp/contracts';
import { Prisma, type Action, type ActionTarget } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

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
}
