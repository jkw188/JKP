import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Notification } from '@prisma/client';
import {
  notificationPageSize, type NotificationDto, type NotificationList, type NotificationRead, type NotificationsQuery,
} from '@jkp/contracts';
import { PrismaService } from '../database/prisma.service';

function toDto(row: Notification): NotificationDto {
  return {
    id: row.id,
    eventType: row.eventType,
    taskId: row.taskId,
    taskTitle: row.taskTitle,
    dueDate: row.dueDate.toISOString().slice(0, 10),
    createdAt: row.createdAt.toISOString(),
    readAt: row.readAt?.toISOString() ?? null,
  };
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(accountId: string, { unreadOnly, cursor }: NotificationsQuery): Promise<NotificationList> {
    const where: Prisma.NotificationWhereInput = { accountId, readAt: unreadOnly ? null : undefined };
    if (cursor) {
      const [timestamp, id] = cursor.split('~');
      const createdAt = new Date(timestamp);
      where.OR = [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: id } }];
    }

    const [rows, unreadCount] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: notificationPageSize + 1,
      }),
      this.prisma.notification.count({ where: { accountId, readAt: null } }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const items = rows.slice(0, notificationPageSize);
    const last = items.at(-1);
    return {
      items: items.map(toDto),
      nextCursor: rows.length > notificationPageSize && last ? `${last.createdAt.toISOString()}~${last.id}` : null,
      unreadCount,
    };
  }

  async markRead(accountId: string, id: string): Promise<NotificationRead> {
    return this.prisma.$transaction(async tx => {
      const where = { accountId, id };
      const [updated] = await tx.notification.updateManyAndReturn({
        where: { ...where, readAt: null }, data: { readAt: new Date() },
      });
      const item = updated ?? await tx.notification.findUnique({ where });
      if (!item) throw new NotFoundException('Không tìm thấy thông báo.');
      const unreadCount = await tx.notification.count({ where: { accountId, readAt: null } });
      return { item: toDto(item), unreadCount };
    });
  }
}
