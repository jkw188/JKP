import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { QuarterProjectCreate, QuarterProjectDto, QuarterProjectUpdate } from '@jkp/contracts';
import { Prisma, type PlanPeriod, type QuarterProject } from '@prisma/client';
import { PlanPeriodsService, quarterPeriodNotFound, toPlanPeriodDto } from '../action-management/plan-periods.service';
import { PrismaService } from '../database/prisma.service';

function toProjectDto(project: QuarterProject & { quarterPeriod: PlanPeriod }): QuarterProjectDto {
  const { id, code, name, objective, quarterPeriodId } = project;
  const { label, startDate, endDate } = toPlanPeriodDto(project.quarterPeriod);
  return { id, code, name, objective, quarterPeriodId, quarterLabel: label, startDate, endDate };
}

function handleProjectWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw new ConflictException('Mã dự án đã được sử dụng.');
    if (error.code === 'P2025') throw new NotFoundException('Không tìm thấy dự án quý.');
    if (error.code === 'P2003') throw quarterPeriodNotFound();
  }
  throw error;
}

@Injectable()
export class QuarterProjectsService {
  constructor(private readonly prisma: PrismaService, private readonly periods: PlanPeriodsService) {}

  async list(accountId: string): Promise<QuarterProjectDto[]> {
    const projects = await this.prisma.quarterProject.findMany({
      where: { accountId },
      include: { quarterPeriod: true },
      orderBy: [{ quarterPeriod: { startDate: 'desc' } }, { codeNormalized: 'asc' }],
    });
    return projects.map(toProjectDto);
  }

  async get(accountId: string, id: string): Promise<QuarterProjectDto> {
    const project = await this.prisma.quarterProject.findUnique({
      where: { id, accountId },
      include: { quarterPeriod: true },
    });
    if (!project) throw new NotFoundException('Không tìm thấy dự án quý.');
    return toProjectDto(project);
  }

  async create(accountId: string, input: QuarterProjectCreate): Promise<QuarterProjectDto> {
    await this.periods.requireQuarter(accountId, input.quarterPeriodId);
    try {
      const project = await this.prisma.quarterProject.create({
        data: { ...input, accountId, codeNormalized: input.code.toUpperCase() },
        include: { quarterPeriod: true },
      });
      return toProjectDto(project);
    } catch (error) {
      handleProjectWriteError(error);
    }
  }

  async update(accountId: string, id: string, input: QuarterProjectUpdate): Promise<QuarterProjectDto> {
    if (input.quarterPeriodId !== undefined) {
      await this.get(accountId, id);
      await this.periods.requireQuarter(accountId, input.quarterPeriodId);
    }
    try {
      const project = await this.prisma.quarterProject.update({
        where: { id, accountId },
        data: { ...input, codeNormalized: input.code?.toUpperCase() },
        include: { quarterPeriod: true },
      });
      return toProjectDto(project);
    } catch (error) {
      handleProjectWriteError(error);
    }
  }
}
