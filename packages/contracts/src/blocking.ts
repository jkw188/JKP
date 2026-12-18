import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const blockingWeekdays = [1, 2, 3, 4, 5, 6, 7] as const;
export const blockingWeekdaySchema = z.literal(blockingWeekdays);
export const minutesPerDay = 1440;

const revisionSchema = z.int().min(0).max(2_147_483_647);

const blockingTimeFields = {
  startMinute: z.int('Nhập giờ bắt đầu hợp lệ.').min(0, 'Giờ bắt đầu phải từ 00:00.')
    .max(minutesPerDay - 1, 'Giờ bắt đầu phải trước 24:00.'),
  endMinute: z.int('Nhập giờ kết thúc hợp lệ.').min(1, 'Giờ kết thúc phải sau 00:00.')
    .max(minutesPerDay, 'Giờ kết thúc phải từ 24:00 trở về trước.'),
  note: z.string('Nhập ghi chú hợp lệ.').refine(note => !note.includes('\0'), 'Ghi chú chứa ký tự không hợp lệ.').optional(),
};
const timeRangeError = {
  path: ['endMinute'],
  message: 'Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày.',
};
const validTimeRange = (slot: { startMinute: number; endMinute: number }) => slot.startMinute < slot.endMinute;
const blockName = z.string('Nhập tên khối.').trim().min(1, 'Nhập tên khối.')
  .refine(name => !name.includes('\0'), 'Tên khối chứa ký tự không hợp lệ.');

export const blockingSlotSchema = z.strictObject({
  ...blockingTimeFields,
  label: blockName,
}).refine(validTimeRange, timeRangeError);

export const blockCodeSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,63}$/,
  'Mã khối gồm tối đa 64 ký tự chữ, số, dấu gạch ngang hoặc gạch dưới.');

export const blockCreateSchema = z.strictObject({
  code: blockCodeSchema,
  name: blockName,
  description: z.string().trim().refine(value => !value.includes('\0'), 'Mô tả chứa ký tự không hợp lệ.').optional(),
});
export const blockSchema = z.strictObject({
  id: z.uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
});
export const blockingTimeSchema = z.strictObject({
  ...blockingTimeFields,
  blockId: z.uuid('Chọn một khối trong danh mục.'),
}).refine(validTimeRange, timeRangeError);
export const blockingScheduleDaySchema = z.strictObject({
  weekday: blockingWeekdaySchema,
  revision: revisionSchema,
  slots: z.array(blockingTimeSchema),
});
export const blockingScheduleUpdateSchema = z.strictObject({
  days: z.array(blockingScheduleDaySchema).min(1).max(blockingWeekdays.length)
    .refine(days => new Set(days.map(day => day.weekday)).size === days.length, 'Mỗi thứ chỉ xuất hiện một lần.'),
});
export const blockingScheduleSchema = z.strictObject({
  days: z.array(blockingScheduleDaySchema).length(blockingWeekdays.length),
});

export const blockingImportBlockSchema = blockCreateSchema.extend({
  createOnly: z.boolean().optional(),
});
export const blockingImportTimeSchema = z.strictObject({
  ...blockingTimeFields,
  blockCode: blockCodeSchema,
}).refine(validTimeRange, timeRangeError);
export const blockingImportSchema = z.strictObject({
  blocks: z.array(blockingImportBlockSchema).refine(
    blocks => new Set(blocks.map(block => block.code)).size === blocks.length, 'Mỗi mã khối chỉ xuất hiện một lần.'),
  days: z.array(blockingScheduleDaySchema.extend({ slots: z.array(blockingImportTimeSchema) }))
    .length(blockingWeekdays.length)
    .refine(days => new Set(days.map(day => day.weekday)).size === days.length, 'Mỗi thứ chỉ xuất hiện một lần.'),
});
export const blockingImportResultSchema = z.strictObject({
  schedule: blockingScheduleSchema,
  blocks: z.array(blockSchema),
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

export const dashboardCurrentBlockingSchema = z.strictObject({
  slot: blockingSlotSchema.nullable(),
  upcoming: z.array(blockingSlotSchema),
});

export const todayBlockingUpdateSchema = z.strictObject({
  slots: z.array(blockingTimeSchema),
});
export const todayBlockingSchema = z.strictObject({
  date: calendarDateSchema,
  weekday: blockingWeekdaySchema,
  timeZone: z.string(),
  customized: z.boolean(),
  slots: z.array(blockingTimeSchema),
});

export const blockingRowIssueSchema  = z.object({
  index: z.int().nonnegative(),
  field: z.enum(['startMinute', 'endMinute', 'label', 'note']),
  message: z.string(),
});
export const blockingScheduleIssueSchema = z.object({
  weekday: blockingWeekdaySchema,
  index: z.int().nonnegative(),
  field: z.enum(['startMinute', 'endMinute', 'blockId', 'note']),
  message: z.string(),
});

export type Block = z.infer<typeof blockSchema>;
export type BlockCreate = z.infer<typeof blockCreateSchema>;
export type BlockingTime = z.infer<typeof blockingTimeSchema>;
export type BlockingScheduleDay = z.infer<typeof blockingScheduleDaySchema>;
export type BlockingSchedule = z.infer<typeof blockingScheduleSchema>;
export type BlockingScheduleUpdate = z.infer<typeof blockingScheduleUpdateSchema>;
export type BlockingScheduleIssue = z.infer<typeof blockingScheduleIssueSchema>;
export type BlockingImport = z.infer<typeof blockingImportSchema>;
export type BlockingImportBlock = z.infer<typeof blockingImportBlockSchema>;
export type BlockingImportResult = z.infer<typeof blockingImportResultSchema>;
export type BlockingWeekday = z.infer<typeof blockingWeekdaySchema>;
export type BlockingSlot = z.infer<typeof blockingSlotSchema>;
export type BlockingDayUpdate = z.infer<typeof blockingDayUpdateSchema>;
export type BlockingDay = z.infer<typeof blockingDaySchema>;
export type BlockingWeek = z.infer<typeof blockingWeekSchema>;
export type BlockingRowIssue = z.infer<typeof blockingRowIssueSchema>;
export type DashboardBlockingDto = z.infer<typeof dashboardBlockingSchema>;
export type DashboardCurrentBlockingDto = z.infer<typeof dashboardCurrentBlockingSchema>;
export type TodayBlocking = z.infer<typeof todayBlockingSchema>;
export type TodayBlockingUpdate = z.infer<typeof todayBlockingUpdateSchema>;
