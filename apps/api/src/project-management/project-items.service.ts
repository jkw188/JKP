import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  DeliverableCreate, DeliverableDto, DeliverableListQuery, DeliverablePage, DeliverableUpdate,
  ProjectTaskCreate, ProjectTaskDto, ProjectTaskListQuery, ProjectTaskPage, ProjectTaskUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';
import { MilestonesService } from './milestones.service';
import { toDatabaseDate } from './project-management.data';
import {
  afterProjectItemCursor, projectItemPage, projectItemPageSize, projectItemsByDueDate, serializeProjectItem,
} from './project-items.data';

@Injectable()
export class ProjectItemsService {
  constructor(private readonly prisma: PrismaService, private readonly milestones: MilestonesService) {}

  async listTasks(accountId: string, projectId: string, query: ProjectTaskListQuery): Promise<ProjectTaskPage> {
    const where = await this.listScope(accountId, projectId, query);
    const rows = await this.prisma.projectTask.findMany({
      where: { ...where, status: query.status }, orderBy: projectItemsByDueDate, take: projectItemPageSize + 1,
    });
    return projectItemPage(rows);
  }

  async listDeliverables(accountId: string, projectId: string, query: DeliverableListQuery): Promise<DeliverablePage> {
    const where = await this.listScope(accountId, projectId, query);
    const rows = await this.prisma.deliverable.findMany({
      where: { ...where, status: query.status }, orderBy: projectItemsByDueDate, take: projectItemPageSize + 1,
    });
    return projectItemPage(rows);
  }

  async getTask(accountId: string, projectId: string, id: string): Promise<ProjectTaskDto> {
    const task = await this.prisma.projectTask.findUnique({ where: { id, projectId, project: { accountId } } });
    if (!task) throw new NotFoundException('Công việc không khả dụng trong dự án này.');
    return serializeProjectItem(task);
  }

  async getDeliverable(accountId: string, projectId: string, id: string): Promise<DeliverableDto> {
    const deliverable = await this.prisma.deliverable.findUnique({ where: { id, projectId, project: { accountId } } });
    if (!deliverable) throw new NotFoundException('Đầu ra không khả dụng trong dự án này.');
    return serializeProjectItem(deliverable);
  }

  // Evidence routes resolve their parent by deliverable ID within the session account.
  async getDeliverableForEvidence(accountId: string, id: string): Promise<DeliverableDto> {
    const deliverable = await this.prisma.deliverable.findUnique({ where: { id, project: { accountId } } });
    if (!deliverable) throw new NotFoundException('Đầu ra không khả dụng.');
    return serializeProjectItem(deliverable);
  }

  async createTask(accountId: string, projectId: string, input: ProjectTaskCreate): Promise<ProjectTaskDto> {
    await this.requireParent(accountId, projectId, input.milestoneId);
    const task = await this.write(this.prisma.projectTask.create({
      data: { ...input, projectId, dueDate: toDatabaseDate(input.dueDate) },
    }));
    return serializeProjectItem(task);
  }

  async createDeliverable(accountId: string, projectId: string, input: DeliverableCreate): Promise<DeliverableDto> {
    await this.requireParent(accountId, projectId, input.milestoneId);
    const deliverable = await this.write(this.prisma.deliverable.create({
      data: { ...input, projectId, dueDate: toDatabaseDate(input.dueDate) },
    }));
    return serializeProjectItem(deliverable);
  }

  async updateTask(accountId: string, projectId: string, id: string, input: ProjectTaskUpdate): Promise<ProjectTaskDto> {
    if (input.milestoneId) await this.milestones.get(accountId, projectId, input.milestoneId);
    const [task] = await this.write(this.prisma.projectTask.updateManyAndReturn({
      where: { id, projectId, project: { accountId } }, data: { ...input, dueDate: toDatabaseDate(input.dueDate) },
    }));
    if (!task) throw new NotFoundException('Công việc không khả dụng trong dự án này.');
    return serializeProjectItem(task);
  }

  async updateDeliverable(accountId: string, projectId: string, id: string, input: DeliverableUpdate): Promise<DeliverableDto> {
    if (input.milestoneId) await this.milestones.get(accountId, projectId, input.milestoneId);
    const [deliverable] = await this.write(this.prisma.deliverable.updateManyAndReturn({
      where: { id, projectId, project: { accountId } }, data: { ...input, dueDate: toDatabaseDate(input.dueDate) },
    }));
    if (!deliverable) throw new NotFoundException('Đầu ra không khả dụng trong dự án này.');
    return serializeProjectItem(deliverable);
  }

  private async listScope(accountId: string, projectId: string, { milestoneId, cursor }: ProjectTaskListQuery | DeliverableListQuery) {
    await this.requireParent(accountId, projectId, milestoneId);
    return { projectId, project: { accountId }, milestoneId, OR: afterProjectItemCursor(cursor) };
  }

  private async requireParent(accountId: string, projectId: string, milestoneId?: string | null) {
    if (milestoneId) {
      await this.milestones.get(accountId, projectId, milestoneId);
      return;
    }
    const project = await this.prisma.project.findUnique({ where: { id: projectId, accountId }, select: { id: true } });
    if (!project) throw new NotFoundException('Dự án không khả dụng.');
  }

  private async write<Result>(operation: Prisma.PrismaPromise<Result>): Promise<Result> {
    try {
      return await operation;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new NotFoundException('Dự án hoặc mốc không còn khả dụng.');
      }
      throw error;
    }
  }
}
