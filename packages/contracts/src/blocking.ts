import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const blockingWeekdays = [1, 2, 3, 4, 5, 6, 7] as const;
export const blockingWeekdaySchema = z.literal(blockingWeekdays);
export const minutesPerDay = 1440;

const revisionSchema = z.int().min(0).max(2_147_483_647);

export const blockingSlotSchema = z.strictObject({
  startMinute: z.int('Nhập giờ bắt đầu hợp lệ.').min(0, 'Giờ bắt đầu phải từ 00:00.')
    .max(minutesPerDay - 1, 'Giờ bắt đầu phải trước 24:00.'),
  endMinute: z.int('Nhập giờ kết thúc hợp lệ.').min(1, 'Giờ kết thúc phải sau 00:00.')
    .max(minutesPerDay, 'Giờ kết thúc phải từ 24:00 trở về trước.'),
  label: z.string('Nhập nhãn.').trim().min(1, 'Nhập nhãn.')
    .refine(label => !label.includes('\0'), 'Nhãn chứa ký tự không hợp lệ.'),
  note: z.string('Nhập ghi chú hợp lệ.').refine(note => !note.includes('\0'), 'Ghi chú chứa ký tự không hợp lệ.').optional(),
}).refine(slot => slot.startMinute < slot.endMinute, {
  path: ['endMinute'],
  message: 'Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày.',
});

export const blockingDayUpdateSchema = z.strictObject({
  revision: revisionSchema,
  slots: z.array(blockingSlotSchema),
});

export const blockingDaySchema = blockingDayUpdateSchema.extend({ weekday: blockingWeekdaySchema });
export const blockingWeekSchema = z.strictObject({
  days: z.array(blockingDaySchema).length(blockingWeekdays.length),
});

export const dashboardBlockingQuerySchema = z.strictObject({ date: calendarDateSchema.optional() });

export const dashboardBlockingSchema = z.strictObject({
  date: calendarDateSchema,
  weekday: blockingWeekdaySchema,
  timeZone: z.string(),
  slots: z.array(blockingSlotSchema),
});

export const blockingRowIssueSchema = z.object({
  index: z.int().nonnegative(),
  field: z.enum(['startMinute', 'endMinute', 'label', 'note']),
  message: z.string(),
});

export type BlockingWeekday = z.infer<typeof blockingWeekdaySchema>;
export type BlockingSlot = z.infer<typeof blockingSlotSchema>;
export type BlockingDayUpdate = z.infer<typeof blockingDayUpdateSchema>;
export type BlockingDay = z.infer<typeof blockingDaySchema>;
export type BlockingWeek = z.infer<typeof blockingWeekSchema>;
export type BlockingRowIssue = z.infer<typeof blockingRowIssueSchema>;
export type DashboardBlockingDto = z.infer<typeof dashboardBlockingSchema>;
