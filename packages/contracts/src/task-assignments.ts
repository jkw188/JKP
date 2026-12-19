import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const taskPriorityGroupSchema = z.enum([
  'IMPORTANT_URGENT',
  'IMPORTANT_NOT_URGENT',
  'URGENT_NOT_IMPORTANT',
  'NOT_IMPORTANT_NOT_URGENT',
], 'Chọn nhóm ưu tiên hợp lệ.');

export const taskAssignmentCreateSchema = z.strictObject({
  title: z.string({ error: 'Nhập nội dung task.' }).trim().min(1, 'Nhập nội dung task.')
    .refine(title => !title.includes('\0'), 'Nội dung task chứa ký tự không hợp lệ.'),
  priorityGroup: taskPriorityGroupSchema,
  dueDate: calendarDateSchema.nullish(),
});

export const taskAssignmentUpdateSchema = taskAssignmentCreateSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

const cursorSchema = z.templateLiteral([z.iso.datetime({ precision: 3 }), '~', z.uuid()]);
export const defaultTaskPageSize = 14;
export const maxTaskPageSize = 100;

export const taskAssignmentsQuerySchema = z.strictObject({
  priorityGroup: taskPriorityGroupSchema,
  cursor: cursorSchema.optional(),
  pageSize: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .pipe(z.number().int().min(1).max(maxTaskPageSize)).optional(),
});

export const completedTaskAssignmentsQuerySchema = z.strictObject({
  cursor: cursorSchema.optional(),
  pageSize: z.string().regex(/^[1-9]\d*$/).transform(Number)
    .pipe(z.number().int().min(1).max(maxTaskPageSize)).optional(),
});

export const taskAssignmentDtoSchema = taskAssignmentCreateSchema.extend({
  id: z.uuid(),
  dueDate: calendarDateSchema.nullable(),
  completedAt: z.iso.datetime().nullable(),
});

export const taskAssignmentPageSchema = z.strictObject({
  items: z.array(taskAssignmentDtoSchema),
  nextCursor: cursorSchema.nullable(),
});

export const completedTaskAssignmentPageSchema = taskAssignmentPageSchema.extend({
  total: z.number().int().nonnegative(),
});

export const taskAssignmentSummarySchema = z.strictObject({
  totalOpen: z.number().int().nonnegative(),
  overdueOpen: z.number().int().nonnegative(),
  asOfDate: calendarDateSchema,
});

export type TaskPriorityGroup = z.infer<typeof taskPriorityGroupSchema>;
export type TaskAssignmentCreate = z.infer<typeof taskAssignmentCreateSchema>;
export type TaskAssignmentUpdate = z.infer<typeof taskAssignmentUpdateSchema>;
export type TaskAssignmentsQuery = z.infer<typeof taskAssignmentsQuerySchema>;
export type CompletedTaskAssignmentsQuery = z.infer<typeof completedTaskAssignmentsQuerySchema>;
export type TaskAssignmentDto = z.infer<typeof taskAssignmentDtoSchema>;
export type TaskAssignmentPage = z.infer<typeof taskAssignmentPageSchema>;
export type CompletedTaskAssignmentPage = z.infer<typeof completedTaskAssignmentPageSchema>;
export type TaskAssignmentSummary = z.infer<typeof taskAssignmentSummarySchema>;
