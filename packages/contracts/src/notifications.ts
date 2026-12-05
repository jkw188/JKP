import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

const cursorSchema = z.templateLiteral([z.iso.datetime({ precision: 3 }), '~', z.uuid()]);
const unreadCountSchema = z.number().int().nonnegative();

export const notificationPageSize = 20;

export const notificationsQuerySchema = z.strictObject({
  unreadOnly: z.enum(['true', 'false']).transform(value => value === 'true').optional(),
  cursor: cursorSchema.optional(),
});

export const notificationDtoSchema = z.strictObject({
  id: z.uuid(),
  eventType: z.literal('TASK_OVERDUE'),
  taskId: z.uuid(),
  taskTitle: z.string(),
  dueDate: calendarDateSchema,
  createdAt: z.iso.datetime(),
  readAt: z.iso.datetime().nullable(),
});

export const notificationListSchema = z.strictObject({
  items: z.array(notificationDtoSchema),
  nextCursor: cursorSchema.nullable(),
  unreadCount: unreadCountSchema,
});

export const notificationReadSchema = z.strictObject({
  item: notificationDtoSchema,
  unreadCount: unreadCountSchema,
});

export type NotificationsQuery = z.infer<typeof notificationsQuerySchema>;
export type NotificationDto = z.infer<typeof notificationDtoSchema>;
export type NotificationList = z.infer<typeof notificationListSchema>;
export type NotificationRead = z.infer<typeof notificationReadSchema>;
