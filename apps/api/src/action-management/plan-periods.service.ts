import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  calendarDateSchema,
  generateThreeYearPeriods,
  periodTypeSchema,
  type PeriodType,
  type PlanPeriodDto,
  type PlanScheduleDto,
} from "@jkp/contracts";
import type { PlanPeriod, Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service";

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
    const triennial = await db.planPeriod.findFirst({
      where: { accountId, periodType: "TRIENNIALLY" },
      orderBy: { startDate: "asc" },
      select: { startDate: true, endDate: true },
    });
    if (triennial) {
      return {
        startDate: triennial.startDate.toISOString().slice(0, 10),
        endDate: triennial.endDate.toISOString().slice(0, 10),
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
    const [range, grouped] = await Promise.all([
      this.getScheduleRange(accountId, db),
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
    return { ...range, counts };
  }

  async configureThreeYearSchedule(
    accountId: string,
    startDate: string,
  ): Promise<PlanScheduleDto> {
    const generated = generateThreeYearPeriods(startDate);
    const keyOf = (periodType: PeriodType, start: string) =>
      `${periodType}:${start}`;
    const generatedByKey = new Map(
      generated.map((period) => [keyOf(period.periodType, period.startDate), period]),
    );

    return this.prisma.$transaction(
      async (tx) => {
        const existing = await tx.planPeriod.findMany({
          where: { accountId },
          orderBy: { startDate: "asc" },
        });
        const existingByKey = new Map(
          existing.map((period) => [
            keyOf(period.periodType, period.startDate.toISOString().slice(0, 10)),
            period,
          ]),
        );

        const toCreate = generated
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

        for (const period of existing) {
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

        const obsolete = existing.filter(
          (period) =>
            !generatedByKey.has(
              keyOf(period.periodType, period.startDate.toISOString().slice(0, 10)),
            ),
        );

        const obsoleteQuarters = obsolete.filter(
          (period) => period.periodType === "QUARTER",
        );
        if (obsoleteQuarters.length > 0) {
          const linkedProjects = await tx.quarterProject.findMany({
            where: {
              accountId,
              quarterPeriodId: { in: obsoleteQuarters.map((q) => q.id) },
            },
            select: { id: true, quarterPeriodId: true },
          });
          if (linkedProjects.length > 0) {
            const oldQuarters = existing.filter(
              (period) => period.periodType === "QUARTER",
            );
            const oldQuarterIndex = new Map(
              oldQuarters.map((quarter, index) => [quarter.id, index]),
            );
            const targetQuarterStartDates = generated
              .filter((period) => period.periodType === "QUARTER")
              .map((period) => new Date(period.startDate));
            const newQuarters = await tx.planPeriod.findMany({
              where: {
                accountId,
                periodType: "QUARTER",
                startDate: { in: targetQuarterStartDates },
              },
              orderBy: { startDate: "asc" },
              select: { id: true },
            });
            if (newQuarters.length > 0) {
              for (const project of linkedProjects) {
                const idx = oldQuarterIndex.get(project.quarterPeriodId) ?? 0;
                const replacement =
                  newQuarters[Math.min(idx, newQuarters.length - 1)];
                await tx.quarterProject.update({
                  where: { id: project.id },
                  data: { quarterPeriodId: replacement.id },
                });
              }
            }
          }
        }

        if (obsolete.length > 0) {
          await tx.planPeriod.deleteMany({
            where: { accountId, id: { in: obsolete.map((period) => period.id) } },
          });
        }

        return this.getSchedule(accountId, tx);
      },
      { timeout: 30_000 },
    );
  }
}
