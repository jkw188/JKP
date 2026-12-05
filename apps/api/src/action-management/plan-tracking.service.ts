import { Injectable, NotFoundException } from '@nestjs/common';
import {
  fieldReviewPeriodTypes, type ActionStatus, type ActionStatusDto, type PeriodType,
  type PlanPeriodDto, type PlanTrackingDto, type QuarterlyActionDto, type TrackingRowDto,
} from '@jkp/contracts';
import type { ActionItemKind, Prisma } from '@prisma/client';
import { AuditWriterService } from '../audit-log/audit-writer.service';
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
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: PlanPeriodsService,
    private readonly audit: AuditWriterService,
  ) {}

  async getTracking(accountId: string, periodId: string): Promise<PlanTrackingDto> {
    const period = await this.periods.requirePeriod(accountId, periodId);
    return { period, items: await this.listTrackingRows(accountId, period) };
  }

  async listTrackingRows(accountId: string, period: PlanPeriodDto): Promise<TrackingRowDto[]> {
    const showReview = reviewPeriods.has(period.periodType);
    const items = await this.prisma.action.findMany({
      where: { accountId, kind: showReview ? undefined : 'ACTION' },
      orderBy: [{ field: { name: 'asc' } }, { fieldId: 'asc' }, { kind: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      select: {
        id: true, kind: true, name: true, fieldId: true, field: { select: { name: true } },
        ...valueForPeriod(period.id, period.periodType),
      },
    });
    return items.map(item => ({
      itemId: item.id, kind: item.kind, name: item.name, fieldId: item.fieldId, fieldName: item.field.name,
      targetText: item.targets[0]?.targetText ?? null, status: item.statuses[0]?.status ?? null,
    }));
  }

  async setStatus(accountId: string, periodId: string, itemId: string, status: ActionStatus | null): Promise<ActionStatusDto> {
    return this.prisma.$transaction(async tx => {
      const period = await this.periods.requirePeriod(accountId, periodId, undefined, tx);
      // The Action exists even when the status row is absent or has been cleared.
      const [item] = await tx.$queryRaw<{ id: string; kind: ActionItemKind }[]>`
        SELECT "id", "kind" FROM "Action"
        WHERE "accountId" = ${accountId}::uuid AND "id" = ${itemId}::uuid
        FOR NO KEY UPDATE`;
      if (!item || (item.kind === 'FIELD_REVIEW' && !reviewPeriods.has(period.periodType))) {
        throw new NotFoundException('Không tìm thấy mục theo dõi trong kỳ.');
      }

      const key = { actionId: item.id, periodId: period.id };
      const where = { actionId_periodId: key };
      const previous = await tx.actionPeriodStatus.findUnique({ where, select: { status: true } });
      const before = previous?.status ?? null;
      if (before !== status) {
        if (status === null) {
          await tx.actionPeriodStatus.delete({ where });
        } else {
          await tx.actionPeriodStatus.upsert({
            where, create: { ...key, accountId, status }, update: { status },
          });
        }
        await this.audit.recordActionStatus(tx, accountId, { itemId: item.id, periodId: period.id, before, after: status });
      }
      return { itemId, periodId, status };
    });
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
