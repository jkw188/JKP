import { Injectable, NotFoundException } from '@nestjs/common';
import {
  fieldReviewPeriodTypes, type ActionStatus, type ActionStatusDto, type PeriodType,
  type PlanTrackingDto, type QuarterlyActionDto,
} from '@jkp/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { PlanPeriodsService } from './plan-periods.service';

const reviewPeriods = new Set<PeriodType>(fieldReviewPeriodTypes);

function valueForPeriod(periodId: string, periodType: PeriodType) {
  return {
    targets: { where: { periodType }, select: { targetText: true } },
    statuses: { where: { periodId }, select: { status: true } },
  };
}

@Injectable()
export class PlanTrackingService {
  constructor(private readonly prisma: PrismaService, private readonly periods: PlanPeriodsService) {}

  async getTracking(accountId: string, periodId: string): Promise<PlanTrackingDto> {
    const period = await this.periods.requirePeriod(accountId, periodId);
    const showReview = reviewPeriods.has(period.periodType);
    const items = await this.prisma.action.findMany({
      where: { accountId, kind: showReview ? undefined : 'ACTION' },
      orderBy: [{ field: { name: 'asc' } }, { fieldId: 'asc' }, { kind: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true, kind: true, name: true, fieldId: true, field: { select: { name: true } },
        ...valueForPeriod(periodId, period.periodType),
      },
    });
    return {
      period,
      items: items.map(item => ({
        itemId: item.id, kind: item.kind, name: item.name, fieldId: item.fieldId, fieldName: item.field.name,
        targetText: item.targets[0]?.targetText ?? null, status: item.statuses[0]?.status ?? null,
      })),
    };
  }

  async setStatus(accountId: string, periodId: string, itemId: string, status: ActionStatus | null): Promise<ActionStatusDto> {
    const period = await this.periods.requirePeriod(accountId, periodId);
    const item = await this.prisma.action.findUnique({
      where: { accountId_id: { accountId, id: itemId } }, select: { kind: true },
    });
    if (!item || (item.kind === 'FIELD_REVIEW' && !reviewPeriods.has(period.periodType))) {
      throw new NotFoundException('Không tìm thấy mục theo dõi trong kỳ.');
    }

    if (status === null) {
      await this.prisma.actionPeriodStatus.deleteMany({ where: { accountId, actionId: itemId, periodId } });
    } else {
      await this.prisma.$executeRaw`
        INSERT INTO "ActionPeriodStatus" ("accountId", "actionId", "periodId", "status")
        VALUES (${accountId}::uuid, ${itemId}::uuid, ${periodId}::uuid, ${status}::"ActionStatus")
        ON CONFLICT ("actionId", "periodId") DO UPDATE SET "status" = EXCLUDED."status"`;
    }
    return { itemId, periodId, status };
  }

  async getQuarterlyActions(
    accountId: string, actionIds: readonly string[], quarterPeriodId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<QuarterlyActionDto[]> {
    await this.periods.requireQuarter(accountId, quarterPeriodId, db);
    if (actionIds.length === 0) return [];

    const actions = await db.action.findMany({
      where: { accountId, kind: 'ACTION', id: { in: [...actionIds] } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, ...valueForPeriod(quarterPeriodId, 'QUARTER') },
    });
    return actions.map(action => ({
      actionId: action.id, name: action.name,
      quarterlyTarget: action.targets[0]?.targetText ?? null, status: action.statuses[0]?.status ?? null,
    }));
  }
}
