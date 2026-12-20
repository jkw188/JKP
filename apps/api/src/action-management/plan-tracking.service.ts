import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  COMPLETED_EARLY_STATUS, fieldReviewPeriodTypes, trackingStatusColorSchema, type ActionStatus, type ActionStatusDto,
  type PeriodType, type PlanPeriodDto, type PlanTrackingDto, type PlanTrackingMatrixDto,
  type PlanTrackingMatrixQuery, type QuarterlyActionDto, type TrackingRowDto, type TrackingStatusColor,
  type TrackingStatusCreate, type TrackingStatusDto, type TrackingStatusUpdate,
} from '@jkp/contracts';
import { Prisma, type ActionItemKind } from '@prisma/client';
import { AuditWriterService } from '../audit-log/audit-writer.service';
import { PrismaService } from '../database/prisma.service';
import { PlanPeriodsService, toPlanPeriodDto } from './plan-periods.service';

const reviewPeriods = new Set<PeriodType>(fieldReviewPeriodTypes);

function valueForPeriod(periodId: string, periodType: PeriodType) {
  return {
    targets: { where: { periodType }, select: { targetText: true } },
    statuses: { where: { periodId }, select: { status: true } },
  };
}

function toStatusDto(row: { id: string; code: string; label: string; color: string; position: number }): TrackingStatusDto {
  const parsedColor = trackingStatusColorSchema.safeParse(row.color);
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    color: (parsedColor.success ? parsedColor.data : 'slate') as TrackingStatusColor,
    position: row.position,
  };
}

@Injectable()
export class PlanTrackingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly periods: PlanPeriodsService,
    private readonly audit: AuditWriterService,
  ) {}

  async listStatuses(accountId: string): Promise<TrackingStatusDto[]> {
    const rows = await this.prisma.trackingStatus.findMany({
      where: { accountId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toStatusDto);
  }

  async createStatus(accountId: string, input: TrackingStatusCreate): Promise<TrackingStatusDto> {
    if (input.code.trim().toUpperCase() === COMPLETED_EARLY_STATUS) {
      throw new BadRequestException(`Trạng thái "${COMPLETED_EARLY_STATUS}" là trạng thái hệ thống, không thể tạo thủ công.`);
    }
    try {
      const aggregate = await this.prisma.trackingStatus.aggregate({
        where: { accountId },
        _max: { position: true },
      });
      const position = (aggregate._max.position ?? -1) + 1;
      const created = await this.prisma.trackingStatus.create({
        data: { accountId, code: input.code, label: input.label, color: input.color, position },
      });
      return toStatusDto(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Mã trạng thái đã tồn tại.');
      }
      throw error;
    }
  }

  async updateStatus(accountId: string, statusId: string, input: TrackingStatusUpdate): Promise<TrackingStatusDto> {
    const existing = await this.prisma.trackingStatus.findUnique({
      where: { accountId_id: { accountId, id: statusId } },
      select: { code: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy trạng thái.');
    if (existing.code === COMPLETED_EARLY_STATUS || input.code?.trim().toUpperCase() === COMPLETED_EARLY_STATUS) {
      throw new BadRequestException(`Trạng thái "${COMPLETED_EARLY_STATUS}" là trạng thái hệ thống, không thể chỉnh sửa.`);
    }
    try {
      const updated = await this.prisma.trackingStatus.update({
        where: { accountId_id: { accountId, id: statusId } },
        data: input,
      });
      return toStatusDto(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') throw new NotFoundException('Không tìm thấy trạng thái.');
        if (error.code === 'P2002') throw new ConflictException('Mã trạng thái đã tồn tại.');
      }
      throw error;
    }
  }

  async deleteStatus(accountId: string, statusId: string): Promise<{ id: string }> {
    const existing = await this.prisma.trackingStatus.findUnique({
      where: { accountId_id: { accountId, id: statusId } },
      select: { code: true },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy trạng thái.');
    if (existing.code === COMPLETED_EARLY_STATUS) {
      throw new BadRequestException(`Trạng thái "${COMPLETED_EARLY_STATUS}" là trạng thái hệ thống, không thể xóa.`);
    }
    try {
      await this.prisma.trackingStatus.delete({
        where: { accountId_id: { accountId, id: statusId } },
      });
      return { id: statusId };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Không tìm thấy trạng thái.');
      }
      throw error;
    }
  }

  async getTracking(accountId: string, periodId: string): Promise<PlanTrackingDto> {
    const period = await this.periods.requirePeriod(accountId, periodId);
    return { period, items: await this.listTrackingRows(accountId, period) };
  }

  async getMatrix(accountId: string, query: PlanTrackingMatrixQuery): Promise<PlanTrackingMatrixDto> {
    const { type, from, to } = query;
    const showReview = reviewPeriods.has(type);
    const [schedule, statusDefinitions, rawPeriods, rawItems] = await Promise.all([
      this.periods.getScheduleRange(accountId),
      this.listStatuses(accountId),
      this.prisma.planPeriod.findMany({
        where: {
          accountId,
          periodType: type,
          ...(from ? { endDate: { gte: new Date(from) } } : {}),
          ...(to ? { startDate: { lte: new Date(to) } } : {}),
        },
        orderBy: { startDate: 'asc' },
      }),
      this.prisma.action.findMany({
        where: { accountId, kind: showReview ? undefined : 'ACTION' },
        orderBy: [{ kind: 'asc' }, { field: { name: 'asc' } }, { fieldId: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          kind: true,
          name: true,
          fieldId: true,
          blockLabel: true,
          note: true,
          field: { select: { name: true } },
          blockLinks: {
            orderBy: [{ position: 'asc' }, { blockId: 'asc' }],
            select: { block: { select: { id: true, code: true, name: true } } },
          },
          targets: { where: { periodType: type }, select: { targetText: true } },
        },
      }),
    ]);

    const periods = rawPeriods.map(toPlanPeriodDto);
    const periodIds = periods.map(period => period.id);
    const rawStatuses = periodIds.length > 0 && rawItems.length > 0
      ? await this.prisma.actionPeriodStatus.findMany({
        where: {
          accountId,
          periodId: { in: periodIds },
          actionId: { in: rawItems.map(item => item.id) },
        },
        select: { actionId: true, periodId: true, status: true },
      })
      : [];

    return {
      periodType: type,
      schedule,
      statusDefinitions,
      periods,
      items: rawItems.map(item => {
        const blocks = item.blockLinks.map(link => link.block);
        const blockLabel = blocks.length > 0 ? blocks.map(block => block.code).join(' / ') : null;
        return {
          itemId: item.id,
          fieldId: item.fieldId,
          fieldName: item.field.name,
          kind: item.kind,
          name: item.name,
          blockLabel,
          blocks,
          note: item.note,
          targetText: item.targets[0]?.targetText ?? null,
        };
      }),
      statuses: rawStatuses.map(entry => ({
        itemId: entry.actionId,
        periodId: entry.periodId,
        status: entry.status,
      })),
    };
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
    if (status === COMPLETED_EARLY_STATUS) {
      throw new BadRequestException('Hãy dùng chức năng Hoàn thành trong Action Plan để đánh dấu hoàn thành sớm.');
    }
    return this.prisma.$transaction(async tx => {
      const period = await this.periods.requirePeriod(accountId, periodId, undefined, tx);
      if (status !== null) {
        const definition = await tx.trackingStatus.findUnique({
          where: { accountId_code: { accountId, code: status } },
          select: { id: true },
        });
        if (!definition) {
          throw new BadRequestException('Trạng thái không tồn tại trong danh sách cấu hình.');
        }
      }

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
      if (before === COMPLETED_EARLY_STATUS) {
        throw new BadRequestException('Ô trạng thái "COMPLETED EARLY" là chỉ đọc. Hãy hoàn tác trong Action Plan nếu muốn chỉnh sửa.');
      }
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
