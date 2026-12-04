import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MilestoneCreate, MilestoneDto, MilestoneList, MilestoneUpdate } from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { milestonesByDueDate, serializeMilestone, toDatabaseDate } from './project-management.data';

function milestoneScope(accountId: string, projectId: string, milestoneId: string) {
  return { id: milestoneId, projectId, project: { accountId } };
}

@Injectable()
export class MilestonesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(accountId: string, projectId: string): Promise<MilestoneList> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId, accountId }, select: { milestones: { orderBy: milestonesByDueDate } },
    });
    if (!project) throw new NotFoundException('Dự án không khả dụng.');
    return { items: project.milestones.map(serializeMilestone) };
  }

  async get(accountId: string, projectId: string, milestoneId: string): Promise<MilestoneDto> {
    const milestone = await this.prisma.milestone.findUnique({ where: milestoneScope(accountId, projectId, milestoneId) });
    if (!milestone) throw new NotFoundException('Mốc không khả dụng trong dự án này.');
    return serializeMilestone(milestone);
  }

  async create(accountId: string, projectId: string, input: MilestoneCreate): Promise<MilestoneDto> {
    try {
      const milestone = await this.prisma.milestone.create({
        data: { ...input, dueDate: toDatabaseDate(input.dueDate), project: { connect: { id: projectId, accountId } } },
      });
      return serializeMilestone(milestone);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Dự án không khả dụng.');
      }
      throw error;
    }
  }

  async update(accountId: string, projectId: string, milestoneId: string, input: MilestoneUpdate): Promise<MilestoneDto> {
    const [milestone] = await this.prisma.milestone.updateManyAndReturn({
      where: milestoneScope(accountId, projectId, milestoneId), data: { ...input, dueDate: toDatabaseDate(input.dueDate) },
    });
    if (!milestone) throw new NotFoundException('Mốc không khả dụng trong dự án này.');
    return serializeMilestone(milestone);
  }
}
