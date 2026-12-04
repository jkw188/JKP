import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const projectStatusSchema = z.enum([
  'PLANNED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED',
], 'Chọn trạng thái dự án hợp lệ.');
export const milestoneStatusSchema = z.enum([
  'PLANNED', 'IN_PROGRESS', 'COMPLETED',
], 'Chọn trạng thái mốc hợp lệ.');

const nameSchema = z.string({ error: 'Nhập tên.' }).trim().min(1, 'Nhập tên.')
  .refine(value => !value.includes('\0'), 'Tên chứa ký tự không hợp lệ.');
const descriptionSchema = z.string({ error: 'Nhập mô tả hợp lệ.' })
  .refine(value => !value.includes('\0'), 'Mô tả chứa ký tự không hợp lệ.');

export const projectDateRangeMessage = 'Ngày dự kiến kết thúc phải từ ngày bắt đầu trở đi.';
const projectDateRangeIssue = { path: ['targetDate'], message: projectDateRangeMessage };
const hasValidDateRange = ({ startDate, targetDate }: { startDate?: string | null; targetDate?: string | null }) =>
  !startDate || !targetDate || startDate <= targetDate;
const hasUpdates = (input: object) => Object.keys(input).length > 0;
const updateMessage = 'Nhập ít nhất một trường cần sửa.';

const projectFields = z.strictObject({
  name: nameSchema,
  description: descriptionSchema.nullish(),
  status: projectStatusSchema.optional(),
  startDate: calendarDateSchema.nullish(),
  targetDate: calendarDateSchema.nullish(),
});
export const projectCreateSchema = projectFields.refine(hasValidDateRange, projectDateRangeIssue);
export const projectUpdateSchema = projectFields.partial()
  .refine(hasUpdates, updateMessage).refine(hasValidDateRange, projectDateRangeIssue);

export const milestoneCreateSchema = z.strictObject({
  name: nameSchema,
  description: descriptionSchema.nullish(),
  status: milestoneStatusSchema.optional(),
  dueDate: calendarDateSchema.nullish(),
});
export const milestoneUpdateSchema = milestoneCreateSchema.partial().refine(hasUpdates, updateMessage);

const projectCursorSchema = z.templateLiteral([z.iso.datetime({ precision: 3 }), '~', z.uuid()],
  'Mốc phân trang không hợp lệ.');
export const projectListQuerySchema = z.strictObject({
  q: z.string({ error: 'Nhập tên tìm kiếm hợp lệ.' }).trim()
    .refine(value => !value.includes('\0'), 'Tên tìm kiếm chứa ký tự không hợp lệ.').optional(),
  status: projectStatusSchema.optional(),
  cursor: projectCursorSchema.optional(),
});
export const projectDtoSchema = projectFields.extend({
  id: z.uuid(),
  accountId: z.uuid(),
  description: descriptionSchema.nullable(),
  status: projectStatusSchema,
  startDate: calendarDateSchema.nullable(),
  targetDate: calendarDateSchema.nullable(),
});
export const milestoneDtoSchema = milestoneCreateSchema.extend({
  id: z.uuid(),
  projectId: z.uuid(),
  description: descriptionSchema.nullable(),
  status: milestoneStatusSchema,
  dueDate: calendarDateSchema.nullable(),
});
export const projectPageSchema = z.strictObject({
  items: z.array(projectDtoSchema),
  nextCursor: projectCursorSchema.nullable(),
});
export const milestoneListSchema = z.strictObject({ items: z.array(milestoneDtoSchema) });
export const projectDetailSchema = z.strictObject({ project: projectDtoSchema, milestones: z.array(milestoneDtoSchema) });

export type ProjectCreate = z.infer<typeof projectCreateSchema>;
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>;
export type MilestoneCreate = z.infer<typeof milestoneCreateSchema>;
export type MilestoneUpdate = z.infer<typeof milestoneUpdateSchema>;
export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type MilestoneStatus = z.infer<typeof milestoneStatusSchema>;
export type ProjectDto = z.infer<typeof projectDtoSchema>;
export type MilestoneDto = z.infer<typeof milestoneDtoSchema>;
export type ProjectListQuery = z.infer<typeof projectListQuerySchema>;
export type ProjectPage = z.infer<typeof projectPageSchema>;
export type ProjectDetailDto = z.infer<typeof projectDetailSchema>;
export type MilestoneList = z.infer<typeof milestoneListSchema>;
