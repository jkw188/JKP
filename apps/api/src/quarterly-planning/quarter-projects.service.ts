import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { QuarterProjectCreate, QuarterProjectDto, QuarterProjectUpdate } from '@jkp/contracts';
import { Prisma, type PlanPeriod } from '@prisma/client';
import { PlanPeriodsService, quarterPeriodNotFound, toPlanPeriodDto } from '../action-management/plan-periods.service';
import { PrismaService } from '../database/prisma.service';
import { syncLearningProducts } from './learning-products';

const projectInclude = { quarterPeriod: true, planPeriod: true, field: { select: { name: true } } } as const;
type ProjectWithPeriod = Prisma.QuarterProjectGetPayload<{ include: typeof projectInclude }>;

function toProjectDto(project: ProjectWithPeriod, plans: PlanPeriod[] = []): QuarterProjectDto {
  const { id, code, name, objective, fieldId, field, quarterPeriodId, quarterPeriod } = project;
  const { label, startDate, endDate } = toPlanPeriodDto(project.quarterPeriod);
  const plan = project.planPeriod ?? plans.find(period =>
    period.startDate <= quarterPeriod.startDate && period.endDate >= quarterPeriod.endDate);
  return {
    id, code, name, objective, fieldId, fieldName: field?.name ?? null,
    status: code === null ? 'UNLINKED' : 'LINKED',
    threeYearPlan: plan ? toPlanPeriodDto(plan) : null,
    quarterPeriodId, quarterLabel: label, startDate, endDate,
  };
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
    const [projects, plans] = await Promise.all([
      this.prisma.quarterProject.findMany({
        where: { accountId },
        include: projectInclude,
        orderBy: [{ quarterPeriod: { startDate: 'desc' } }, { codeNormalized: 'asc' }, { id: 'asc' }],
      }),
      this.listPlans(accountId),
    ]);
    return projects.map(project => toProjectDto(project, plans));
  }

  async get(accountId: string, id: string): Promise<QuarterProjectDto> {
    const project = await this.prisma.quarterProject.findUnique({
      where: { id, accountId },
      include: projectInclude,
    });
    if (!project) throw new NotFoundException('Không tìm thấy dự án quý.');
    return toProjectDto(project, project.planPeriod ? [] : await this.listPlans(accountId));
  }

  listFields(accountId: string) {
    return this.prisma.actionField.findMany({
      where: { accountId }, select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async create(accountId: string, input: QuarterProjectCreate): Promise<QuarterProjectDto> {
    try {
      const project = await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
        await this.periods.requireQuarter(accountId, input.quarterPeriodId, tx);
        await this.requireField(tx, accountId, input.fieldId);
        const scheduled = await tx.quarterProject.findFirst({
          where: { accountId, quarterPeriodId: input.quarterPeriodId, planPeriodId: { not: null } },
          select: { id: true, code: true },
        });
        const data = { ...input, codeNormalized: input.code.toUpperCase() };
        if (scheduled) {
          if (scheduled.code !== null) throw this.alreadyLinked();
          return this.linkProject(tx, accountId, scheduled.id, input);
        }
        return tx.quarterProject.create({ data: { ...data, accountId }, include: projectInclude });
      });
      return toProjectDto(project, project.planPeriod ? [] : await this.listPlans(accountId));
    } catch (error) {
      handleProjectWriteError(error);
    }
  }

  async update(accountId: string, id: string, input: QuarterProjectUpdate): Promise<QuarterProjectDto> {
    try {
      const project = await this.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE`;
        const current = await tx.quarterProject.findUnique({ where: { id, accountId } });
        if (!current) throw new NotFoundException('Không tìm thấy dự án quý.');
        if (input.quarterPeriodId && input.quarterPeriodId !== current.quarterPeriodId) {
          if (current.planPeriodId) throw new BadRequestException('Kỳ quý của dự án này thuộc lịch kế hoạch 3 năm.');
          await this.periods.requireQuarter(accountId, input.quarterPeriodId, tx);
        }
        if (input.fieldId) await this.requireField(tx, accountId, input.fieldId);
        if (current.code === null) {
          const { code, name, objective, fieldId } = input;
          if (!code || !name || !objective || !fieldId) {
            throw new BadRequestException('Nhập mã, tên, mục tiêu và lĩnh vực để liên kết dự án.');
          }
        }
        const updated = await tx.quarterProject.update({
          where: { id, accountId },
          data: { ...input, codeNormalized: input.code?.toUpperCase() },
          include: projectInclude,
        });
        if (updated.quarterPeriodId !== current.quarterPeriodId) await syncLearningProducts(tx, accountId);
        return updated;
      });
      return toProjectDto(project, project.planPeriod ? [] : await this.listPlans(accountId));
    } catch (error) {
      handleProjectWriteError(error);
    }
  }

  async link(accountId: string, id: string, input: QuarterProjectCreate): Promise<QuarterProjectDto> {
    try {
      const project = await this.prisma.$transaction(async tx => {
        await this.requireField(tx, accountId, input.fieldId);
        return this.linkProject(tx, accountId, id, input);
      });
      return toProjectDto(project);
    } catch (error) {
      handleProjectWriteError(error);
    }
  }

  private async linkProject(tx: Prisma.TransactionClient, accountId: string, id: string, input: QuarterProjectCreate) {
    const { quarterPeriodId, ...fields } = input;
    const { count } = await tx.quarterProject.updateMany({
      where: { id, accountId, quarterPeriodId, code: null },
      data: { ...fields, codeNormalized: fields.code.toUpperCase() },
    });
    if (!count) {
      const existing = await tx.quarterProject.findUnique({ where: { id, accountId } });
      if (!existing) throw new NotFoundException('Không tìm thấy dự án quý.');
      if (existing.quarterPeriodId !== quarterPeriodId) throw quarterPeriodNotFound();
      throw this.alreadyLinked();
    }
    return tx.quarterProject.findUniqueOrThrow({ where: { id, accountId }, include: projectInclude });
  }

  private alreadyLinked() {
    return new ConflictException({ message: 'Kỳ quý này đã có thông tin dự án.', field: 'quarterPeriodId' });
  }

  private listPlans(accountId: string) {
    return this.prisma.planPeriod.findMany({
      where: { accountId, periodType: 'TRIENNIALLY' }, orderBy: { startDate: 'desc' },
    });
  }

  private async requireField(db: Prisma.TransactionClient, accountId: string, id: string) {
    if (!await db.actionField.findUnique({ where: { accountId_id: { accountId, id } }, select: { id: true } })) {
      throw new BadRequestException({ message: 'Chọn lĩnh vực hiện có.', field: 'fieldId' });
    }
  }
}
