import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { calendarDateSchema, type PeriodType, type PlanPeriodDto } from '@jkp/contracts';
import type { PlanPeriod } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

export function quarterPeriodNotFound() {
  return new NotFoundException({
    statusCode: 404, message: 'Không tìm thấy kỳ kế hoạch.', field: 'quarterPeriodId',
  });
}

function invalidQuarter(message: string) {
  return new BadRequestException({ statusCode: 400, message, field: 'quarterPeriodId' });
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

  async list(accountId: string, periodType: PeriodType): Promise<PlanPeriodDto[]> {
    const periods = await this.prisma.planPeriod.findMany({
      where: { accountId, periodType },
      orderBy: { startDate: 'asc' },
    });
    return periods.map(toPlanPeriodDto);
  }

  async requirePeriod(accountId: string, id: string, notFound = new NotFoundException('Không tìm thấy kỳ kế hoạch.')): Promise<PlanPeriodDto> {
    const period = await this.prisma.planPeriod.findUnique({
      where: { accountId_id: { accountId, id } },
    });
    if (!period) throw notFound;
    return toPlanPeriodDto(period);
  }

  async requireQuarter(accountId: string, id: string): Promise<PlanPeriodDto> {
    const quarter = await this.requirePeriod(accountId, id, quarterPeriodNotFound());
    if (quarter.periodType !== 'QUARTER') {
      throw invalidQuarter('Kỳ kế hoạch đã chọn phải là kỳ quý.');
    }
    if (!calendarDateSchema.safeParse(quarter.startDate).success ||
        !calendarDateSchema.safeParse(quarter.endDate).success || quarter.startDate > quarter.endDate) {
      throw invalidQuarter('Mốc ngày của kỳ quý không hợp lệ.');
    }
    return quarter;
  }
}
