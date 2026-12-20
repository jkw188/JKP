import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  calendarDateSchema,
  computeThreeYearEndDate,
  generateThreeYearPeriods,
  generateThreeYearQuarters,
  periodTypeSchema,
  type PeriodType,
  type PlanPeriodDto,
  type PlanScheduleDto,
} from "@jkp/contracts";
import type { PlanPeriod, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";
import { syncLearningProducts } from "../quarterly-planning/learning-products";

export function quarterPeriodNotFound() {
  return new NotFoundException({
    statusCode: 404,
    message: "Không tìm thấy kỳ kế hoạch.",
    field: "quarterPeriodId",
  });
}

function invalidQuarter(message: string) {
  return new BadRequestException({
    statusCode: 400,
    message,
    field: "quarterPeriodId",
  });
}

export function toPlanPeriodDto(period: PlanPeriod): PlanPeriodDto {
  return {
    id: period.id,
    periodType: period.periodType,
    label: period.label,
    startDate: period.startDate.toISOString().slice(0, 10),
    endDate: period.endDate.toISOString().slice(0, 10),
  };
}

export async function seedQuarterProjects(db: Prisma.TransactionClient, plan: PlanPeriod) {
  const startDate = plan.startDate.toISOString().slice(0, 10);
  const coversThreeYears = computeThreeYearEndDate(startDate) === plan.endDate.toISOString().slice(0, 10);
  const generated = coversThreeYears ? generateThreeYearQuarters(startDate).map(quarter => ({
    ...quarter, accountId: plan.accountId, startDate: new Date(quarter.startDate), endDate: new Date(quarter.endDate),
  })) : [];
  if (generated.length) await db.planPeriod.createMany({ data: generated, skipDuplicates: true });
  const quarters = await db.planPeriod.findMany({
    where: {
      accountId: plan.accountId,
      periodType: 'QUARTER',
      ...(generated.length
        ? { startDate: { in: generated.map(quarter => quarter.startDate) } }
        : { startDate: { gte: plan.startDate }, endDate: { lte: plan.endDate } }),
    },
    select: { id: true, quarterProjects: {
      where: { planPeriodId: null },
      select: { id: true },
      orderBy: [{ codeNormalized: 'asc' }, { id: 'asc' }],
      take: 1,
    } },
  });
  const scheduled = await db.quarterProject.findMany({
    where: { planPeriodId: plan.id }, select: { quarterPeriodId: true },
  });
  const covered = new Set(scheduled.map(project => project.quarterPeriodId));
  for (const quarter of quarters) {
    if (covered.has(quarter.id)) continue;
    const legacyProject = quarter.quarterProjects[0];
    if (legacyProject) {
      await db.quarterProject.update({ where: { id: legacyProject.id }, data: { planPeriodId: plan.id } });
    } else {
      await db.quarterProject.create({
        data: { accountId: plan.accountId, quarterPeriodId: quarter.id, planPeriodId: plan.id },
      });
    }
  }
}

@Injectable()
export class PlanPeriodsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    accountId: string,
    periodType: PeriodType,
  ): Promise<PlanPeriodDto[]> {
    const periods = await this.prisma.planPeriod.findMany({
      where: { accountId, periodType },
      orderBy: { startDate: "asc" },
    });
    return periods.map(toPlanPeriodDto);
  }

  async requirePeriod(
    accountId: string,
    id: string,
    notFound = new NotFoundException("Không tìm thấy kỳ kế hoạch."),
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<PlanPeriodDto> {
    const period = await db.planPeriod.findUnique({
      where: { accountId_id: { accountId, id } },
    });
    if (!period) throw notFound;
    return toPlanPeriodDto(period);
  }

  async requireQuarter(
    accountId: string,
    id: string,
    db?: Prisma.TransactionClient,
  ): Promise<PlanPeriodDto> {
    const quarter = await this.requirePeriod(
      accountId,
      id,
      quarterPeriodNotFound(),
      db,
    );
    if (quarter.periodType !== "QUARTER") {
      throw invalidQuarter("Kỳ kế hoạch đã chọn phải là kỳ quý.");
    }
    if (
      !calendarDateSchema.safeParse(quarter.startDate).success ||
      !calendarDateSchema.safeParse(quarter.endDate).success ||
      quarter.startDate > quarter.endDate
    ) {
      throw invalidQuarter("Mốc ngày của kỳ quý không hợp lệ.");
    }
    return quarter;
  }

  async getScheduleRange(
    accountId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<{ startDate: string | null; endDate: string | null }> {
    const plans = await db.planPeriod.aggregate({
      where: { accountId, periodType: "TRIENNIALLY" },
      _min: { startDate: true }, _max: { endDate: true },
    });
    if (plans._min.startDate && plans._max.endDate) {
      return {
        startDate: plans._min.startDate.toISOString().slice(0, 10),
        endDate: plans._max.endDate.toISOString().slice(0, 10),
      };
    }
    const aggregate = await db.planPeriod.aggregate({
      where: { accountId },
      _min: { startDate: true },
      _max: { endDate: true },
    });
    return {
      startDate: aggregate._min.startDate
        ? aggregate._min.startDate.toISOString().slice(0, 10)
        : null,
      endDate: aggregate._max.endDate
        ? aggregate._max.endDate.toISOString().slice(0, 10)
        : null,
    };
  }

  async getSchedule(
    accountId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<PlanScheduleDto> {
    const [latest, grouped] = await Promise.all([
      db.planPeriod.findFirst({
        where: { accountId, periodType: "TRIENNIALLY" },
        orderBy: { startDate: "desc" },
        select: { startDate: true, endDate: true },
      }),
      db.planPeriod.groupBy({
        by: ["periodType"],
        where: { accountId },
        _count: { _all: true },
      }),
    ]);
    const counts = Object.fromEntries(
      periodTypeSchema.options.map((type) => [type, 0]),
    ) as Record<PeriodType, number>;
    for (const entry of grouped) {
      counts[entry.periodType] = entry._count._all;
    }
    const range = latest ? { startDate: latest.startDate.toISOString().slice(0, 10),
      endDate: latest.endDate.toISOString().slice(0, 10) } : await this.getScheduleRange(accountId, db);
    return { ...range, counts };
  }

  async configureThreeYearSchedule(
    accountId: string,
    startDate: string,
    createNew = false,
  ): Promise<PlanScheduleDto> {
    const generated = generateThreeYearPeriods(startDate);
    const endDate = new Date(generated[0].endDate);
    const keyOf = (periodType: PeriodType, start: string) =>
      `${periodType}:${start}`;
    const generatedByKey = new Map(
      generated.map((period) => [keyOf(period.periodType, period.startDate), period]),
    );

    return this.prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
        const existing = await tx.planPeriod.findMany({
          where: { accountId },
          orderBy: { startDate: "asc" },
        });
        const plans = existing.filter(period => period.periodType === "TRIENNIALLY");
        const current = createNew ? undefined : plans.at(-1);
        const overlapping = plans.find(plan =>
          plan.id !== current?.id && plan.startDate <= endDate && plan.endDate >= new Date(startDate),
        );
        if (overlapping) {
          if (createNew && overlapping.startDate.toISOString().slice(0, 10) === startDate
            && overlapping.endDate.getTime() === endDate.getTime()) {
            await seedQuarterProjects(tx, overlapping);
            return this.getSchedule(accountId, tx);
          }
          throw new ConflictException("Khoảng ngày trùng với một kế hoạch 3 năm đã có.");
        }
        const plan = current
          ? await tx.planPeriod.update({ where: { id: current.id }, data: { startDate: new Date(startDate), endDate } })
          : await tx.planPeriod.create({
            data: { accountId, periodType: "TRIENNIALLY", label: generated[0].label, startDate: new Date(startDate), endDate },
          });
        const existingPeriods = existing.filter(period => period.periodType !== "TRIENNIALLY");
        const existingByKey = new Map(
          existingPeriods.map((period) => [
            keyOf(period.periodType, period.startDate.toISOString().slice(0, 10)),
            period,
          ]),
        );

        const toCreate = generated.slice(1)
          .filter(
            (period) => !existingByKey.has(keyOf(period.periodType, period.startDate)),
          )
          .map((period) => ({
            accountId,
            periodType: period.periodType,
            label: period.label,
            startDate: new Date(period.startDate),
            endDate: new Date(period.endDate),
          }));

        if (toCreate.length > 0) {
          await tx.planPeriod.createMany({ data: toCreate });
        }

        for (const period of existingPeriods) {
          const isoStart = period.startDate.toISOString().slice(0, 10);
          const isoEnd = period.endDate.toISOString().slice(0, 10);
          const next = generatedByKey.get(keyOf(period.periodType, isoStart));
          if (next && (next.label !== period.label || next.endDate !== isoEnd)) {
            await tx.planPeriod.update({
              where: { id: period.id },
              data: { label: next.label, endDate: new Date(next.endDate) },
            });
          }
        }

        const obsolete = current ? existingPeriods.filter(
          period => period.startDate >= current.startDate && period.endDate <= current.endDate
            && !generatedByKey.has(keyOf(period.periodType, period.startDate.toISOString().slice(0, 10))),
        ) : [];

        if (current && current.startDate.getTime() !== plan.startDate.getTime()) {
          const currentStart = current.startDate.toISOString().slice(0, 10);
          const oldQuarters = existingPeriods.filter(period => period.periodType === "QUARTER"
            && period.startDate >= current.startDate && period.endDate <= current.endDate);
          const oldIndicesByStart = computeThreeYearEndDate(currentStart) === current.endDate.toISOString().slice(0, 10)
            ? new Map(generateThreeYearQuarters(currentStart).map((quarter, index) => [quarter.startDate, index]))
            : new Map<string, number>();
          const oldIndices = new Map(oldQuarters.map((quarter, index) =>
            [quarter.id, oldIndicesByStart.get(quarter.startDate.toISOString().slice(0, 10)) ?? index]));
          const targetQuarters = await tx.planPeriod.findMany({
            where: { accountId, periodType: "QUARTER", startDate: {
              in: generated.filter(period => period.periodType === "QUARTER").map(period => new Date(period.startDate)),
            } },
            orderBy: { startDate: "asc" },
          });
          const obsoleteIds = obsolete.filter(period => period.periodType === "QUARTER").map(period => period.id);
          const projects = await tx.quarterProject.findMany({
            where: { accountId, OR: [{ planPeriodId: plan.id }, { quarterPeriodId: { in: obsoleteIds } }] },
            select: { id: true, planPeriodId: true, quarterPeriodId: true },
          });
          await tx.quarterProject.updateMany({ where: { planPeriodId: plan.id }, data: { planPeriodId: null } });
          const assigned = new Set<string>();
          for (const project of projects) {
            const index = oldIndices.get(project.quarterPeriodId) ?? 0;
            const replacement = targetQuarters[Math.min(index, targetQuarters.length - 1)];
            const planPeriodId = project.planPeriodId && !assigned.has(replacement.id) ? project.planPeriodId : null;
            if (planPeriodId) assigned.add(replacement.id);
            await tx.quarterProject.update({
              where: { id: project.id },
              data: { planPeriodId, quarterPeriodId: replacement.id },
            });
          }
        }

        if (obsolete.length > 0) {
          await tx.planPeriod.deleteMany({
            where: { accountId, id: { in: obsolete.map((period) => period.id) } },
          });
        }

        await seedQuarterProjects(tx, plan);
        if (current && current.startDate.getTime() !== plan.startDate.getTime()) await syncLearningProducts(tx, accountId);

        const statusCount = await tx.trackingStatus.count({ where: { accountId } });
        if (statusCount === 0) {
          await tx.trackingStatus.createMany({
            data: [
              { accountId, code: "FINISHED", label: "Hoàn thành", color: "emerald", position: 0 },
              { accountId, code: "PARTIAL", label: "Một phần", color: "amber", position: 1 },
              { accountId, code: "NEW", label: "Mới", color: "sky", position: 2 },
              { accountId, code: "REST", label: "Nghỉ", color: "slate", position: 3 },
            ],
            skipDuplicates: true,
          });
        }

        return this.getSchedule(accountId, tx);
      },
      { timeout: 30_000 },
    );
  }
}
