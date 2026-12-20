import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type TaskAssignment } from '@prisma/client';
import {
  defaultTaskPageSize, type CompletedTaskAssignmentPage, type CompletedTaskAssignmentsQuery,
  type TaskAssignmentCreate, type TaskAssignmentDto, type TaskAssignmentPage,
  type TaskAssignmentsQuery, type TaskAssignmentSummary, type TaskAssignmentUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

const applicationDateFormatter = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
});

function serializeTask(task: TaskAssignment): TaskAssignmentDto {
  return {
    id: task.id,
    title: task.title,
    priorityGroup: task.priorityGroup,
    dueDate: task.dueDate?.toISOString().slice(0, 10) ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}

function parseDueDate(date: string | null | undefined) {
  return date ? new Date(date) : date;
}

@Injectable()
export class TaskAssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    accountId: string, { priorityGroup, cursor, pageSize = defaultTaskPageSize }: TaskAssignmentsQuery,
  ): Promise<TaskAssignmentPage> {
    const where: Prisma.TaskAssignmentWhereInput = { accountId, priorityGroup, completedAt: null };
    if (cursor) {
      const [date, id] = cursor.split('~');
      const createdAt = new Date(date);
      where.OR = [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }];
    }
    const rows = await this.prisma.taskAssignment.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: pageSize + 1,
    });
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      items: page.map(serializeTask),
      nextCursor: rows.length > pageSize && last ? `${last.createdAt.toISOString()}~${last.id}` : null,
    };
  }

  async listCompleted(
    accountId: string, { cursor, pageSize = defaultTaskPageSize }: CompletedTaskAssignmentsQuery,
  ): Promise<CompletedTaskAssignmentPage> {
    const baseWhere: Prisma.TaskAssignmentWhereInput = { accountId, completedAt: { not: null } };
    const where: Prisma.TaskAssignmentWhereInput = { ...baseWhere };
    if (cursor) {
      const [date, id] = cursor.split('~');
      const completedAt = new Date(date);
      where.OR = [{ completedAt: { lt: completedAt } }, { completedAt, id: { lt: id } }];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.taskAssignment.findMany({
        where, orderBy: [{ completedAt: 'desc' }, { id: 'desc' }], take: pageSize + 1,
      }),
      this.prisma.taskAssignment.count({ where: baseWhere }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const page = rows.slice(0, pageSize);
    const last = page.at(-1);
    return {
      items: page.map(serializeTask),
      nextCursor: rows.length > pageSize && last?.completedAt
        ? `${last.completedAt.toISOString()}~${last.id}`
        : null,
      total,
    };
  }

  async summary(accountId: string, now = new Date()): Promise<TaskAssignmentSummary> {
    const { year, month, day } = Object.fromEntries(
      applicationDateFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
    );
    const asOfDate = `${year}-${month}-${day}`;
    const open = { accountId, completedAt: null };
    const [totalOpen, overdueOpen] = await this.prisma.$transaction([
      this.prisma.taskAssignment.count({ where: open }),
      this.prisma.taskAssignment.count({ where: { ...open, dueDate: { lt: new Date(asOfDate) } } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { totalOpen, overdueOpen, asOfDate };
  }

  async getOpen(accountId: string, id: string): Promise<TaskAssignmentDto> {
    const task = await this.prisma.taskAssignment.findUnique({ where: { id, accountId, completedAt: null } });
    if (!task) throw new NotFoundException('Không tìm thấy task đang mở.');
    return serializeTask(task);
  }

  async create(accountId: string, input: TaskAssignmentCreate): Promise<TaskAssignmentDto> {
    const task = await this.prisma.taskAssignment.create({
      data: { ...input, accountId, dueDate: parseDueDate(input.dueDate) },
    });
    return serializeTask(task);
  }

  async update(accountId: string, id: string, input: TaskAssignmentUpdate): Promise<TaskAssignmentDto> {
    const [task] = await this.prisma.taskAssignment.updateManyAndReturn({
      where: { id, accountId, completedAt: null },
      data: { ...input, dueDate: parseDueDate(input.dueDate) },
    });
    if (task) return serializeTask(task);
    await this.findOwned(accountId, id);
    throw new ConflictException('Task đã hoàn thành. Hãy tải lại bảng.');
  }

  async complete(accountId: string, id: string): Promise<TaskAssignmentDto> {
    return this.prisma.$transaction(async tx => {
      const [task] = await tx.taskAssignment.updateManyAndReturn({
        where: { id, accountId, completedAt: null },
        data: { completedAt: new Date() },
      });
      const resolved = task ?? await this.findOwned(accountId, id, tx);
      if (resolved.learningSessionId) {
        await tx.learningSession.updateMany({
          where: { id: resolved.learningSessionId },
          data: { completed: true },
        });
      }
      return serializeTask(resolved);
    });
  }

  async restore(accountId: string, id: string): Promise<TaskAssignmentDto> {
    return this.prisma.$transaction(async tx => {
      const [task] = await tx.taskAssignment.updateManyAndReturn({
        where: { id, accountId, completedAt: { not: null } },
        data: { completedAt: null },
      });
      const resolved = task ?? await this.findOwned(accountId, id, tx);
      if (resolved.learningSessionId) {
        await tx.learningSession.updateMany({
          where: { id: resolved.learningSessionId },
          data: { completed: false },
        });
      }
      return serializeTask(resolved);
    });
  }

  async remove(accountId: string, id: string): Promise<void> {
    const { count } = await this.prisma.taskAssignment.deleteMany({ where: { id, accountId } });
    if (!count) throw new NotFoundException('Không tìm thấy task.');
  }

  private async findOwned(accountId: string, id: string, db: Prisma.TransactionClient = this.prisma) {
    const task = await db.taskAssignment.findUnique({ where: { id, accountId } });
    if (!task) throw new NotFoundException('Không tìm thấy task.');
    return task;
  }
}
