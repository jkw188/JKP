import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const reflectionRatings = [1, 2, 3, 4, 5] as const;
export const reflectionRatingLabels = {
  1: 'Rất chưa hài lòng',
  2: 'Chưa hài lòng',
  3: 'Bình thường',
  4: 'Hài lòng',
  5: 'Rất hài lòng',
} as const;

export const reflectionMonthSchema = z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, 'Chọn tháng hợp lệ theo định dạng YYYY-MM.');
const reflectionTextSchema = z.string('Nội dung phải là văn bản.').trim()
  .refine(text => !text.includes('\u0000'), 'Nội dung có ký tự không hợp lệ.').nullable();
const reflectionRatingSchema = z.int('Nhập điểm nguyên từ 1 đến 5.')
  .min(1, 'Nhập điểm từ 1 đến 5.').max(5, 'Nhập điểm từ 1 đến 5.').nullable();
const reflectionFields = {
  content: reflectionTextSchema,
  rating: reflectionRatingSchema,
};

export const reflectionMonthQuerySchema = z.strictObject({ month: reflectionMonthSchema.optional() });
export const reflectionWeekQuerySchema = z.strictObject({ weekStart: calendarDateSchema.optional() });
export const reflectionDayParamsSchema = z.object({ entryDate: calendarDateSchema });
export const reflectionSaveSchema = z.strictObject({
  ...reflectionFields,
  revision: z.int('Phiên bản nhật ký không hợp lệ.').min(0).max(2147483647),
}).refine(
  ({ content, rating }) => !!(content || rating !== null),
  { path: ['root'], message: 'Nhập nội dung nhật ký hoặc điểm tự đánh giá.' },
);

export const dailyReflectionSchema = z.object({
  ...reflectionFields,
  entryDate: calendarDateSchema,
  revision: z.int().positive(),
});
export const reflectionDaySchema = z.object({
  entryDate: calendarDateSchema,
  entry: dailyReflectionSchema.nullable(),
});
export const reflectionMonthDtoSchema = z.object({
  month: reflectionMonthSchema,
  entryDates: z.array(calendarDateSchema),
});
export const reflectionWeekDtoSchema = z.object({
  weekStart: calendarDateSchema,
  weekEnd: calendarDateSchema,
  prevWeekStart: calendarDateSchema,
  nextWeekStart: calendarDateSchema.nullable(),
  items: z.array(dailyReflectionSchema),
});

export const reflectionActionLinkInputSchema = z.strictObject({
  fieldId: z.guid('Chọn lĩnh vực hợp lệ trong Action Plan.'),
});
export const reflectionActionLinkDtoSchema = z.object({
  actionId: z.guid(),
  actionName: z.string(),
  fieldId: z.guid(),
  fieldName: z.string(),
});
export const reflectionActionLinkResponseSchema = z.object({
  link: reflectionActionLinkDtoSchema.nullable(),
});

export type ReflectionSave = z.infer<typeof reflectionSaveSchema>;
export type DailyReflection = z.infer<typeof dailyReflectionSchema>;
export type ReflectionDay = z.infer<typeof reflectionDaySchema>;
export type ReflectionMonthDto = z.infer<typeof reflectionMonthDtoSchema>;
export type ReflectionWeekDto = z.infer<typeof reflectionWeekDtoSchema>;
export type ReflectionActionLinkInput = z.infer<typeof reflectionActionLinkInputSchema>;
export type ReflectionActionLinkDto = z.infer<typeof reflectionActionLinkDtoSchema>;
export type ReflectionActionLinkResponse = z.infer<typeof reflectionActionLinkResponseSchema>;
