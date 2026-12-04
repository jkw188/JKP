import { z } from 'zod';
import { blockingSlotSchema, blockingWeekdaySchema, blockingWeekdays } from './blocking';
import { calendarDateSchema } from './quarterly-planning';
import { effectivePreferencesSchema } from './user-preferences';

export function addCalendarDays(date: string, days: number): string {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().split('T')[0];
}

export function calendarWeekStart(date: string): string {
  const weekday = new Date(date).getUTCDay();
  return addCalendarDays(date, -((weekday + 6) % 7));
}

// The last full Monday–Sunday week representable with four-digit years.
export const timetableLastDate = '9999-12-26';
export const timetableDateSchema = calendarDateSchema
  .refine(date => date <= timetableLastDate, 'Ngày phải thuộc một tuần lịch hợp lệ.');
export const timetableWeekStartSchema = timetableDateSchema
  .refine(date => new Date(date).getUTCDay() === 1, 'Ngày bắt đầu tuần phải là thứ Hai.');
export const timetableQuerySchema = z.strictObject({ weekStart: timetableWeekStartSchema.optional() });

const text = z.string().trim().refine(value => !value.includes('\0'), 'Nội dung chứa ký tự không hợp lệ.');
const optionalText = text.nullable().optional();
const timeFields = {
  startMinute: blockingSlotSchema.shape.startMinute,
  endMinute: blockingSlotSchema.shape.endMinute,
};
const validRange = ({ startMinute, endMinute }: { startMinute: number; endMinute: number }) => startMinute < endMinute;
const rangeError = {
  path: ['endMinute'],
  message: 'Giờ kết thúc phải sau giờ bắt đầu. Với lịch qua nửa đêm, hãy tách thành hai mục.',
};
export const timetableTimeRangeSchema = z.strictObject(timeFields).refine(validRange, rangeError);

const itemFields = z.strictObject({
  date: timetableDateSchema,
  title: text.min(1, 'Nhập tên lịch.'),
  ...timeFields,
  location: optionalText,
  note: optionalText,
});
export const timetableItemFieldsSchema = itemFields.refine(validRange, rangeError);
export const timetableCreateSchema = timetableItemFieldsSchema.safeExtend({
  clientRequestId: text.min(1, 'Nhập mã lần gửi.').max(128, 'Mã lần gửi tối đa 128 ký tự.'),
});
export const timetableUpdateSchema = itemFields.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

export const timetableItemSchema = timetableItemFieldsSchema.safeExtend({
  id: z.guid(),
  location: z.string().nullable(),
  note: z.string().nullable(),
});
export const timetableWeekSchema = z.strictObject({
  weekStart: timetableWeekStartSchema,
  weekEnd: timetableDateSchema,
  timeZone: effectivePreferencesSchema.shape.timeZone,
  items: z.array(timetableItemSchema),
  blockingByDay: z.array(z.strictObject({
    date: timetableDateSchema,
    weekday: blockingWeekdaySchema,
    slots: z.array(blockingSlotSchema),
  })).length(blockingWeekdays.length),
});
export const timetableInputErrorSchema = z.strictObject({
  statusCode: z.literal(400),
  message: z.string(),
  issues: z.array(z.object({ field: z.string(), message: z.string() })),
});

export type TimetableCreate = z.infer<typeof timetableCreateSchema>;
export type TimetableUpdate = z.infer<typeof timetableUpdateSchema>;
export type TimetableItemDto = z.infer<typeof timetableItemSchema>;
export type TimetableWeekDto = z.infer<typeof timetableWeekSchema>;
