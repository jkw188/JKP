import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const actionLogCategorySchema = z.enum([
  'BOOK', 'PODCAST', 'HEALTH', 'TECH_EXPLORE', 'FINANCE', 'COMMUNITY_SOFTWARE', 'BRANDING',
], 'Chọn nhóm ghi chép hợp lệ.');

export const actionLogCategoryLabels: Record<z.infer<typeof actionLogCategorySchema>, string> = {
  BOOK: 'BOOK',
  PODCAST: 'PODCAST',
  HEALTH: 'HEALTH',
  TECH_EXPLORE: 'TECH EXPLORE',
  FINANCE: 'FINANCE',
  COMMUNITY_SOFTWARE: 'COMMUNITY SOFTWARE',
  BRANDING: 'BRANDING',
};

export const actionLogPageSize = 20;

const id = z.guid('Chọn định danh hợp lệ.');
const text = z.string().trim().refine(value => !value.includes('\0'), 'Nội dung chứa ký tự không hợp lệ.');
const optionalText = text.nullable().optional();

export const actionLogFieldsSchema = z.strictObject({
  logDate: calendarDateSchema,
  category: actionLogCategorySchema,
  title: text.min(1, 'Nhập tiêu đề.'),
  content: text.min(1, 'Nhập nội dung.'),
  source: optionalText,
  note: optionalText,
});

export const actionLogCreateSchema = actionLogFieldsSchema.extend({
  actionId: id.toLowerCase(),
  clientRequestId: text.min(1).max(128),
});

export const actionLogUpdateSchema = actionLogFieldsSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

const timestamp = z.iso.datetime({ precision: 3 });
export const actionLogCursorSchema = z.templateLiteral([calendarDateSchema, '~', timestamp, '~', z.uuid()])
  .refine(value => !value.startsWith('0000-'), 'Mốc phân trang không hợp lệ.');

export const actionLogQuerySchema = z.strictObject({
  actionId: id.optional(),
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  category: actionLogCategorySchema.optional(),
  cursor: actionLogCursorSchema.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'], message: 'Đến ngày phải từ ngày bắt đầu trở đi.',
});

export const actionLogDtoSchema = actionLogFieldsSchema.extend({
  id,
  actionId: id,
  actionName: z.string(),
  source: z.string().nullable(),
  note: z.string().nullable(),
});

export const actionLogListSchema = z.object({
  items: z.array(actionLogDtoSchema),
  nextCursor: actionLogCursorSchema.nullable(),
});

export const actionLogInputErrorSchema = z.object({
  statusCode: z.literal(400),
  message: z.string(),
  issues: z.array(z.object({ field: z.string(), message: z.string() })),
});

export type ActionLogCreate = z.infer<typeof actionLogCreateSchema>;
export type ActionLogUpdate = z.infer<typeof actionLogUpdateSchema>;
export type ActionLogQuery = z.infer<typeof actionLogQuerySchema>;
export type ActionLogDto = z.infer<typeof actionLogDtoSchema>;
export type ActionLogList = z.infer<typeof actionLogListSchema>;
