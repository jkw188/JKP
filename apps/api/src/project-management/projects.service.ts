import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  projectDateRangeMessage, type ProjectCreate, type ProjectDetailDto, type ProjectDto,
  type ProjectListQuery, type ProjectPage, type ProjectUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { serializeProject, toDatabaseDate } from './project-management.data';

const pageSize = 25;

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(accountId: string, { q, status, cursor }: ProjectListQuery): Promise<ProjectPage> {
    const where: Prisma.ProjectWhereInput = { accountId, status };
    if (q) where.name = { contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' };
    if (cursor) {
      const [date, id] = cursor.split('~');
      const createdAt = new Date(date);
      where.OR = [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }];
    }
    const projects = await this.prisma.project.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize + 1,
    });
    const page = projects.slice(0, pageSize);
    const last = page.at(-1);
    return {
      items: page.map(serializeProject),
      nextCursor: projects.length > pageSize && last ? `${last.createdAt.toISOString()}~${last.id}` : null,
    };
  }

  async create(accountId: string, input: ProjectCreate): Promise<ProjectDto> {
    const project = await this.prisma.project.create({
      data: {
        ...input,
        accountId,
        startDate: toDatabaseDate(input.startDate),
        targetDate: toDatabaseDate(input.targetDate),
      },
    });
    return serializeProject(project);
  }

  async detail(accountId: string, projectId: string): Promise<ProjectDetailDto> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId, accountId },
      include: {
        quarterProducts: {
          orderBy: [{ quarterProject: { quarterPeriod: { startDate: 'desc' } } }, { id: 'asc' }],
          select: {
            id: true,
            field: true,
            quarterProject: {
              select: {
                id: true,
                code: true,
                name: true,
                quarterPeriod: { select: { label: true } },
              },
            },
          },
        },
      },
    });
    if (!project) throw new NotFoundException('Dự án không khả dụng.');
    return {
      project: serializeProject(project),
      linkedQuarterProducts: project.quarterProducts.map(item => ({
        productId: item.id,
        quarterProjectId: item.quarterProject.id,
        quarterLabel: item.quarterProject.quarterPeriod.label,
        quarterProjectName: item.quarterProject.name,
        quarterProjectCode: item.quarterProject.code,
        field: item.field,
      })),
    };
  }

  async update(accountId: string, projectId: string, input: ProjectUpdate): Promise<ProjectDto> {
    const startDate = toDatabaseDate(input.startDate);
    const targetDate = toDatabaseDate(input.targetDate);
    const scope = { id: projectId, accountId };
    const where: Prisma.ProjectWhereInput = { ...scope };
    let dateField: 'startDate' | 'targetDate' | undefined;

    // Check an omitted date against the stored value in the same statement that updates the row.
    if (startDate && targetDate === undefined) {
      where.OR = [{ targetDate: null }, { targetDate: { gte: startDate } }];
      dateField = 'startDate';
    } else if (targetDate && startDate === undefined) {
      where.OR = [{ startDate: null }, { startDate: { lte: targetDate } }];
      dateField = 'targetDate';
    }

    const updated = await this.prisma.$transaction(async db => {
      const [project] = await db.project.updateManyAndReturn({ where, data: { ...input, startDate, targetDate } });
      if (!project) return null;
      if (input.name !== undefined) {
        await db.quarterProduct.updateMany({
          where: { linkedProjectId: projectId },
          data: { name: project.name },
        });
      }
      return project;
    });

    if (updated) return serializeProject(updated);
    if (dateField && await this.prisma.project.findUnique({ where: scope, select: { id: true } })) {
      throw new BadRequestException({ statusCode: 400, message: projectDateRangeMessage, field: dateField });
    }
    throw new NotFoundException('Dự án không khả dụng.');
  }
}
