import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  COMPLETED_EARLY_STATUS,
  type DailyReflection,
  type PeriodType,
  type ReflectionActionLinkDto,
  type ReflectionActionLinkInput,
  type ReflectionActionLinkResponse,
  type ReflectionDay,
  type ReflectionMonthDto,
  type ReflectionSave,
  type ReflectionWeekDto,
} from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

const entryFields = {
  content: true,
  rating: true,
  revision: true,
} satisfies Prisma.DailyReflectionSelect;

const reflectionActionTargets: ReadonlyArray<{ periodType: PeriodType; targetText: string }> = [
  { periodType: 'DAY', targetText: 'Duy trì mỗi ngày' },
  { periodType: 'WEEK', targetText: 'Duy trì 1 tuần' },
  { periodType: 'MONTH', targetText: 'Duy trì 1 tháng' },
  { periodType: 'QUARTER', targetText: 'Duy trì 1 quý' },
  { periodType: 'YEAR', targetText: 'Duy trì 1 năm' },
  { periodType: 'TRIENNIALLY', targetText: 'Duy trì 3 năm' },
];

const MS_PER_DAY = 86_400_000;

function parseIsoDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

function formatIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(isoDate: string, delta: number) {
  const date = parseIsoDate(isoDate);
  date.setUTCDate(date.getUTCDate() + delta);
  return formatIsoDate(date);
}

function mondayOfWeek(isoDate: string) {
  const date = parseIsoDate(isoDate);
  const day = date.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  date.setUTCDate(date.getUTCDate() + diff);
  return formatIsoDate(date);
}

function daysBetweenInclusive(start: Date, end: Date) {
  return Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1;
}

function countDatesInRange(sortedTimestamps: number[], startMs: number, endMs: number) {
  let lo = 0;
  let hi = sortedTimestamps.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedTimestamps[mid] < startMs) lo = mid + 1;
    else hi = mid;
  }
  const first = lo;
  hi = sortedTimestamps.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedTimestamps[mid] <= endMs) lo = mid + 1;
    else hi = mid;
  }
  return lo - first;
}

@Injectable()
export class PersonalReflectionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
  ) {}

  async listMonth(accountId: string, requestedMonth?: string): Promise<ReflectionMonthDto> {
    const month = requestedMonth ?? (await this.preferences.getToday(accountId)).slice(0, 7);
    const firstDay = new Date(`${month}-01T00:00:00.000Z`);
    const lastDay = new Date(firstDay);
    lastDay.setUTCMonth(firstDay.getUTCMonth() + 1, 0);
    const days = await this.prisma.dailyReflection.findMany({
      where: { accountId, entryDate: { gte: firstDay, lte: lastDay } },
      orderBy: { entryDate: 'asc' },
      select: { entryDate: true },
    });
    return { month, entryDates: days.map(({ entryDate }) => formatIsoDate(entryDate)) };
  }

  async listWeek(accountId: string, requestedWeekStart?: string): Promise<ReflectionWeekDto> {
    const today = await this.preferences.getToday(accountId);
    const currentWeekStart = mondayOfWeek(today);
    const weekStart = requestedWeekStart ? mondayOfWeek(requestedWeekStart) : currentWeekStart;
    if (weekStart > currentWeekStart) {
      throw new BadRequestException({
        statusCode: 400,
        field: 'weekStart',
        message: 'Tuần nhật ký không được sau tuần hiện tại.',
      });
    }
    const weekEnd = addDays(weekStart, 6);
    const prevWeekStart = addDays(weekStart, -7);
    const nextCandidate = addDays(weekStart, 7);
    const nextWeekStart = nextCandidate <= currentWeekStart ? nextCandidate : null;

    const rows = await this.prisma.dailyReflection.findMany({
      where: {
        accountId,
        entryDate: { gte: parseIsoDate(weekStart), lte: parseIsoDate(weekEnd) },
      },
      orderBy: { entryDate: 'desc' },
      select: { entryDate: true, ...entryFields },
    });

    return {
      weekStart,
      weekEnd,
      prevWeekStart,
      nextWeekStart,
      items: rows.map(({ entryDate, ...rest }) => ({
        entryDate: formatIsoDate(entryDate),
        ...rest,
      })),
    };
  }

  async getDay(accountId: string, entryDate: string): Promise<ReflectionDay> {
    const key = await this.dayKey(accountId, entryDate);
    const saved = await this.prisma.dailyReflection.findUnique({
      where: { accountId_entryDate: key },
      select: entryFields,
    });
    return { entryDate, entry: saved ? { entryDate, ...saved } : null };
  }

  async save(accountId: string, entryDate: string, input: ReflectionSave): Promise<{ created: boolean; entry: DailyReflection }> {
    const key = await this.dayKey(accountId, entryDate);
    const { revision, content, rating } = input;
    const data = { content: content || null, rating };
    const entries = this.prisma.dailyReflection;
    const [saved] = revision === 0
      ? await entries.createManyAndReturn({ data: { ...key, ...data, revision: 1 }, skipDuplicates: true, select: entryFields })
      : await entries.updateManyAndReturn({
        where: { ...key, revision },
        data: { ...data, revision: { increment: 1 } },
        select: entryFields,
      });

    if (saved) {
      await this.syncLinkedActionForDates(accountId, [key.entryDate]);
      return { created: revision === 0, entry: { entryDate, ...saved } };
    }

    const current = await entries.findUnique({ where: { accountId_entryDate: key }, select: entryFields });
    if (current && current.content === data.content && current.rating === data.rating) {
      await this.syncLinkedActionForDates(accountId, [key.entryDate]);
      return { created: false, entry: { entryDate, ...current } };
    }
    throw new ConflictException('Phiên bản nhật ký đã thay đổi. Hãy xem bản đã lưu trước khi lưu lại.');
  }

  async getActionPlanLink(accountId: string): Promise<ReflectionActionLinkResponse> {
    const link = await this.prisma.reflectionActionLink.findUnique({
      where: { accountId },
      select: {
        actionId: true,
        action: {
          select: {
            name: true,
            fieldId: true,
            field: { select: { name: true } },
          },
        },
      },
    });
    if (!link) return { link: null };
    return {
      link: {
        actionId: link.actionId,
        actionName: link.action.name,
        fieldId: link.action.fieldId,
        fieldName: link.action.field.name,
      },
    };
  }

  async linkActionPlan(accountId: string, input: ReflectionActionLinkInput): Promise<ReflectionActionLinkDto> {
    return this.prisma.$transaction(async tx => {
      const field = await tx.actionField.findUnique({
        where: { accountId_id: { accountId, id: input.fieldId } },
        select: { id: true, name: true },
      });
      if (!field) throw new NotFoundException('Không tìm thấy lĩnh vực trong Action Plan.');

      const existing = await tx.reflectionActionLink.findUnique({
        where: { accountId },
        select: { actionId: true },
      });
      if (existing) throw new ConflictException('Nhật ký đã được liên kết với Action Plan.');

      const action = await tx.action.create({
        data: {
          accountId,
          fieldId: field.id,
          kind: 'ACTION',
          name: 'Nhật ký',
          targets: {
            create: reflectionActionTargets.map(({ periodType, targetText }) => ({
              periodType,
              targetText,
            })),
          },
        },
        select: { id: true, name: true },
      });

      await tx.reflectionActionLink.create({
        data: { accountId, actionId: action.id },
      });

      await this.syncAllReflectionsForAction(tx, accountId, action.id);

      return {
        actionId: action.id,
        actionName: action.name,
        fieldId: field.id,
        fieldName: field.name,
      };
    }, { timeout: 30_000 });
  }

  async unlinkActionPlan(accountId: string): Promise<void> {
    await this.prisma.reflectionActionLink.deleteMany({ where: { accountId } });
  }

  private async syncLinkedActionForDates(accountId: string, dates: Date[]) {
    if (dates.length === 0) return;
    await this.prisma.$transaction(async tx => {
      const link = await tx.reflectionActionLink.findUnique({
        where: { accountId },
        select: { actionId: true },
      });
      if (!link) return;

      const minDate = new Date(Math.min(...dates.map(d => d.getTime())));
      const maxDate = new Date(Math.max(...dates.map(d => d.getTime())));

      const periods = await tx.planPeriod.findMany({
        where: {
          accountId,
          startDate: { lte: maxDate },
          endDate: { gte: minDate },
        },
        select: { id: true, startDate: true, endDate: true },
      });
      if (periods.length === 0) return;

      await this.markCompletedPeriodsFinished(tx, accountId, link.actionId, periods);
    });
  }

  private async syncAllReflectionsForAction(
    tx: Prisma.TransactionClient,
    accountId: string,
    actionId: string,
  ) {
    const bounds = await tx.dailyReflection.aggregate({
      where: { accountId },
      _min: { entryDate: true },
      _max: { entryDate: true },
    });
    if (!bounds._min.entryDate || !bounds._max.entryDate) return;

    const periods = await tx.planPeriod.findMany({
      where: {
        accountId,
        startDate: { lte: bounds._max.entryDate },
        endDate: { gte: bounds._min.entryDate },
      },
      select: { id: true, startDate: true, endDate: true },
    });
    if (periods.length === 0) return;

    await this.markCompletedPeriodsFinished(tx, accountId, actionId, periods);
  }

  private async markCompletedPeriodsFinished(
    tx: Prisma.TransactionClient,
    accountId: string,
    actionId: string,
    periods: Array<{ id: string; startDate: Date; endDate: Date }>,
  ) {
    const overallStart = new Date(Math.min(...periods.map(p => p.startDate.getTime())));
    const overallEnd = new Date(Math.max(...periods.map(p => p.endDate.getTime())));

    const reflectionDates = await tx.dailyReflection.findMany({
      where: {
        accountId,
        entryDate: { gte: overallStart, lte: overallEnd },
      },
      orderBy: { entryDate: 'asc' },
      select: { entryDate: true },
    });
    if (reflectionDates.length === 0) return;

    const timestamps = reflectionDates.map(r => r.entryDate.getTime());
    const completedPeriodIds: string[] = [];
    for (const period of periods) {
      const expectedDays = daysBetweenInclusive(period.startDate, period.endDate);
      const actualDays = countDatesInRange(timestamps, period.startDate.getTime(), period.endDate.getTime());
      if (actualDays >= expectedDays) {
        completedPeriodIds.push(period.id);
      }
    }
    if (completedPeriodIds.length === 0) return;

    await tx.trackingStatus.upsert({
      where: { accountId_code: { accountId, code: 'FINISHED' } },
      create: { accountId, code: 'FINISHED', label: 'Hoàn thành', color: 'emerald', position: 0 },
      update: {},
    });

    const existing = await tx.actionPeriodStatus.findMany({
      where: { accountId, actionId, periodId: { in: completedPeriodIds } },
      select: { periodId: true, status: true },
    });
    const existingByPeriod = new Map(existing.map(item => [item.periodId, item.status]));

    const toCreate: string[] = [];
    const toUpdate: string[] = [];
    for (const periodId of completedPeriodIds) {
      const currentStatus = existingByPeriod.get(periodId);
      if (currentStatus === 'FINISHED' || currentStatus === COMPLETED_EARLY_STATUS) continue;
      if (currentStatus === undefined) toCreate.push(periodId);
      else toUpdate.push(periodId);
    }

    if (toCreate.length > 0) {
      await tx.actionPeriodStatus.createMany({
        data: toCreate.map(periodId => ({
          accountId,
          actionId,
          periodId,
          status: 'FINISHED',
        })),
        skipDuplicates: true,
      });
    }
    if (toUpdate.length > 0) {
      await tx.actionPeriodStatus.updateMany({
        where: { accountId, actionId, periodId: { in: toUpdate } },
        data: { status: 'FINISHED' },
      });
    }
  }

  private async dayKey(accountId: string, entryDate: string) {
    if (entryDate > await this.preferences.getToday(accountId)) {
      throw new BadRequestException({ statusCode: 400, field: 'entryDate', message: 'Ngày nhật ký không được sau hôm nay.' });
    }
    return { accountId, entryDate: parseIsoDate(entryDate) };
  }
}
