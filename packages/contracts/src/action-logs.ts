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
export const actionLogSourceSchema = z.url({ protocol: /^https?$/ }).or(z.literal('')).nullable().optional();
const customCellSchema = z.strictObject({ fieldId: id, value: text });

export const actionLogFieldsSchema = z.strictObject({
  logDate: calendarDateSchema,
  category: actionLogCategorySchema,
  title: text.min(1, 'Nhập tiêu đề.'),
  content: text.min(1, 'Nhập nội dung.'),
  source: actionLogSourceSchema,
  note: optionalText,
});

export const actionLogCreateSchema = actionLogFieldsSchema.extend({
  actionId: id.toLowerCase(),
  clientRequestId: text.min(1).max(128),
  quarterProjectId: id.optional(),
  logDate: calendarDateSchema.optional(),
  category: actionLogCategorySchema.optional(),
  title: text.optional(),
  content: text.optional(),
  customCell: customCellSchema.optional(),
}).superRefine((input, ctx) => {
  if (input.category) {
    if (!input.title) ctx.addIssue({ code: 'custom', path: ['title'], message: 'Nhập tiêu đề.' });
    if (!input.content) ctx.addIssue({ code: 'custom', path: ['content'], message: 'Nhập nội dung.' });
  } else if (!(input.title || input.content || input.source || input.note || input.customCell?.value)) {
    ctx.addIssue({ code: 'custom', path: ['title'], message: 'Nhập ít nhất một ô để tạo bản ghi.' });
  }
});

export const actionLogUpdateSchema = actionLogFieldsSchema.partial().extend({
  title: text.optional(),
  content: text.optional(),
  customCell: customCellSchema.optional(),
  quarterProjectId: id.optional(),
})
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

const timestamp = z.iso.datetime({ precision: 3 });
export const actionLogCursorSchema = z.templateLiteral([calendarDateSchema, '~', timestamp, '~', z.uuid()])
  .refine(value => !value.startsWith('0000-'), 'Mốc phân trang không hợp lệ.');

export const actionLogQuerySchema = z.strictObject({
  actionId: id.optional(),
  quarterProjectId: id.optional(),
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  category: actionLogCategorySchema.optional(),
  cursor: actionLogCursorSchema.optional(),
  all: z.enum(['true', '1']).optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'], message: 'Đến ngày phải từ ngày bắt đầu trở đi.',
});

export const actionLogDtoSchema = actionLogFieldsSchema.extend({
  id,
  actionId: id,
  actionName: z.string(),
  category: actionLogCategorySchema.nullable(),
  title: z.string(),
  content: z.string(),
  source: z.string().nullable(),
  note: z.string().nullable(),
  quarterProjectId: id.nullable(),
  customValues: z.record(id, z.string()),
});

export const actionLogRegistrationInputSchema = z.strictObject({ quarterProjectId: id.optional() });
export const actionLogUnlinkScopeSchema = z.enum(['CURRENT_QUARTER', 'FROM_CURRENT_TO_END']);
export const actionLogUnlinkQuerySchema = z.strictObject({
  quarterProjectId: id,
  scope: actionLogUnlinkScopeSchema,
});
export const actionLogCustomFieldInputSchema = z.strictObject({
  label: text.min(1, 'Nhập tên trường.').max(80),
});
export const actionLogRegistrationSchema = z.object({
  actionId: id,
  actionName: z.string(),
  quarterProjectId: id.nullable(),
  quarterProjectIds: z.array(id),
  fields: z.array(actionLogCustomFieldInputSchema.extend({ id })),
});
export const actionLogProjectsSchema = z.object({
  currentProjectId: id.nullable(),
  items: z.array(z.object({
    id,
    name: z.string().nullable(),
    quarterLabel: z.string(),
    startDate: calendarDateSchema,
    endDate: calendarDateSchema,
    planPeriodId: id.nullable(),
  })),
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
export type ActionLogRegistration = z.infer<typeof actionLogRegistrationSchema>;
export type ActionLogUnlinkScope = z.infer<typeof actionLogUnlinkScopeSchema>;
export type ActionLogUnlinkQuery = z.infer<typeof actionLogUnlinkQuerySchema>;
export type ActionLogProjects = z.infer<typeof actionLogProjectsSchema>;
