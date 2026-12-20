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
const invalidSourceUrl = 'Nhập đường dẫn nguồn bắt đầu bằng http:// hoặc https://.';
const sourceUrlSchema = z.string({ error: invalidSourceUrl }).trim()
  .regex(/^https?:\/\//i, invalidSourceUrl)
  .pipe(z.url({ protocol: /^https?$/, error: invalidSourceUrl }))
  .refine(url => !/[\u0000-\u001f\u007f]/.test(url), invalidSourceUrl);

export const projectDateRangeMessage = 'Ngày dự kiến kết thúc phải từ ngày bắt đầu trở đi.';
const projectDateRangeIssue = { path: ['targetDate'], message: projectDateRangeMessage };
const hasValidDateRange = ({ startDate, targetDate }: { startDate?: string | null; targetDate?: string | null }) =>
  !startDate || !targetDate || startDate <= targetDate;
const hasUpdates = (input: object) => Object.keys(input).length > 0;
const updateMessage = 'Nhập ít nhất một trường cần sửa.';

const projectFields = z.strictObject({
  name: nameSchema,
  description: descriptionSchema.nullish(),
  sourceUrl: sourceUrlSchema.nullish(),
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
  sourceUrl: sourceUrlSchema.nullable(),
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
export const projectQuarterLinkSchema = z.strictObject({
  productId: z.uuid(),
  quarterProjectId: z.uuid(),
  quarterLabel: z.string(),
  quarterProjectName: z.string().nullable(),
  quarterProjectCode: z.string().nullable(),
  field: z.string(),
});
export const projectDetailSchema = z.strictObject({
  project: projectDtoSchema,
  linkedQuarterProducts: z.array(projectQuarterLinkSchema),
});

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
export type ProjectQuarterLinkDto = z.infer<typeof projectQuarterLinkSchema>;
export type ProjectDetailDto = z.infer<typeof projectDetailSchema>;
export type MilestoneList = z.infer<typeof milestoneListSchema>;

export const projectTaskStatusSchema = z.enum([
  'TODO', 'IN_PROGRESS', 'DONE',
], 'Chọn trạng thái công việc hợp lệ.');
export const deliverableStatusSchema = z.enum([
  'PLANNED', 'IN_PROGRESS', 'DELIVERED',
], 'Chọn trạng thái đầu ra hợp lệ.');

const milestoneIdSchema = z.uuid('Chọn mốc hợp lệ.');
const projectItemFields = z.strictObject({
  title: nameSchema,
  description: descriptionSchema.nullish(),
  dueDate: calendarDateSchema.nullish(),
  milestoneId: milestoneIdSchema.nullish(),
});
export const projectTaskCreateSchema = projectItemFields.extend({ status: projectTaskStatusSchema.optional() });
export const deliverableCreateSchema = projectItemFields.extend({ status: deliverableStatusSchema.optional() });
export const projectTaskUpdateSchema = projectTaskCreateSchema.partial().refine(hasUpdates, updateMessage);
export const deliverableUpdateSchema = deliverableCreateSchema.partial().refine(hasUpdates, updateMessage);

const projectItemDtoFields = projectItemFields.extend({
  id: z.uuid(),
  projectId: z.uuid(),
  description: descriptionSchema.nullable(),
  dueDate: calendarDateSchema.nullable(),
  milestoneId: milestoneIdSchema.nullable(),
});
export const projectTaskDtoSchema = projectItemDtoFields.extend({ status: projectTaskStatusSchema });
export const deliverableDtoSchema = projectItemDtoFields.extend({ status: deliverableStatusSchema });

const projectItemCursorSchema = z.templateLiteral([z.union([z.iso.date(), z.literal('none')]), '~', z.uuid()],
  'Mốc phân trang không hợp lệ.').refine(cursor => {
  const [dueDate] = cursor.split('~');
  return dueDate === 'none' || calendarDateSchema.safeParse(dueDate).success;
}, 'Mốc phân trang không hợp lệ.');
const projectItemListQueryFields = z.strictObject({
  milestoneId: milestoneIdSchema.optional(),
  cursor: projectItemCursorSchema.optional(),
});
export const projectTaskListQuerySchema = projectItemListQueryFields.extend({ status: projectTaskStatusSchema.optional() });
export const deliverableListQuerySchema = projectItemListQueryFields.extend({ status: deliverableStatusSchema.optional() });
const projectItemPageFields = z.strictObject({ nextCursor: projectItemCursorSchema.nullable() });
export const projectTaskPageSchema = projectItemPageFields.extend({ items: z.array(projectTaskDtoSchema) });
export const deliverablePageSchema = projectItemPageFields.extend({ items: z.array(deliverableDtoSchema) });

export type ProjectTaskCreate = z.infer<typeof projectTaskCreateSchema>;
export type DeliverableCreate = z.infer<typeof deliverableCreateSchema>;
export type ProjectTaskUpdate = z.infer<typeof projectTaskUpdateSchema>;
export type DeliverableUpdate = z.infer<typeof deliverableUpdateSchema>;
export type ProjectTaskDto = z.infer<typeof projectTaskDtoSchema>;
export type DeliverableDto = z.infer<typeof deliverableDtoSchema>;
export type ProjectTaskListQuery = z.infer<typeof projectTaskListQuerySchema>;
export type DeliverableListQuery = z.infer<typeof deliverableListQuerySchema>;
export type ProjectTaskPage = z.infer<typeof projectTaskPageSchema>;
export type DeliverablePage = z.infer<typeof deliverablePageSchema>;
