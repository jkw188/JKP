import { z } from 'zod';
import { calendarDateSchema, periodTypeSchema, planPeriodDtoSchema } from './quarterly-planning';

export const actionStatusSchema = z.enum(['NEW', 'PARTIAL', 'FINISHED', 'REST']);
export const actionItemKindSchema = z.enum(['ACTION', 'FIELD_REVIEW']);
export const fieldReviewPeriodTypes = ['MONTH', 'QUARTER', 'YEAR', 'TRIENNIALLY'] as const;

const id = z.guid('Chọn định danh hợp lệ.');
const name = z.string().trim().min(1, 'Nhập tên.');
const optionalText = z.string().trim().min(1, 'Nhập nội dung hoặc để trống.').nullable();
const hasChanges = (input: object) => Object.keys(input).length > 0;

export const actionTargetMapSchema = z.partialRecord(periodTypeSchema, optionalText);
export const actionFieldInputSchema = z.strictObject({ name });
export const actionGoalCreateSchema = z.strictObject({ fieldId: id, name });
export const actionGoalUpdateSchema = actionGoalCreateSchema.partial()
  .refine(hasChanges, 'Nhập ít nhất một trường cần sửa.');

export const actionCreateSchema = z.strictObject({
  fieldId: id,
  goalId: id.nullable().optional(),
  name,
  note: optionalText.optional(),
  blockLabel: optionalText.optional(),
  targets: actionTargetMapSchema.optional(),
});
export const actionUpdateSchema = actionCreateSchema.partial()
  .refine(hasChanges, 'Nhập ít nhất một trường cần sửa.');
export const actionSearchSchema = z.strictObject({ q: z.string().trim().optional() });

export const actionFieldDtoSchema = actionFieldInputSchema.extend({ id });
export const actionGoalDtoSchema = actionGoalCreateSchema.extend({ id });
export const actionDtoSchema = actionCreateSchema.extend({
  id,
  goalId: id.nullable(),
  note: optionalText,
  blockLabel: optionalText,
  targets: actionTargetMapSchema,
});
export const actionPlanDtoSchema = z.object({
  fields: z.array(actionFieldDtoSchema),
  goals: z.array(actionGoalDtoSchema),
  actions: z.array(actionDtoSchema),
});

export const planTrackingQuerySchema = z.strictObject({ periodId: id });
export const trackingRowDtoSchema = z.object({
  itemId: id,
  fieldId: id,
  fieldName: name,
  kind: actionItemKindSchema,
  name,
  targetText: z.string().nullable(),
  status: actionStatusSchema.nullable(),
});
export const planTrackingDtoSchema = z.object({ period: planPeriodDtoSchema, items: z.array(trackingRowDtoSchema) });
export const actionStatusInputSchema = z.strictObject({ status: actionStatusSchema.nullable() });
export const actionStatusDtoSchema = actionStatusInputSchema.extend({ itemId: id, periodId: id });

export const quarterlyActionDtoSchema = z.object({
  actionId: id,
  name,
  quarterlyTarget: z.string().nullable(),
  status: actionStatusSchema.nullable(),
});

export const actionPlanImportRowSchema = z.strictObject({
  fieldName: name,
  goalName: optionalText.optional(),
  name,
  note: optionalText.optional(),
  blockLabel: optionalText.optional(),
  targets: actionTargetMapSchema.optional(),
});

export const actionPlanImportSchema = z.strictObject({
  items: z.array(actionPlanImportRowSchema)
    .min(1, 'Tệp Excel cần có ít nhất một Action.')
    .max(1000, 'Tối đa 1000 Action mỗi lần nhập.'),
});

export const actionPlanImportResultSchema = z.object({
  plan: actionPlanDtoSchema,
  summary: z.object({
    fieldsCreated: z.number().int().nonnegative(),
    goalsCreated: z.number().int().nonnegative(),
    actionsCreated: z.number().int().nonnegative(),
    actionsUpdated: z.number().int().nonnegative(),
  }),
});

export const planScheduleInputSchema = z.strictObject({
  startDate: calendarDateSchema.refine(
    value => value <= '9996-12-31',
    'Ngày bắt đầu phải trước năm 9997 để đủ chu kỳ 3 năm.',
  ),
});

export const planScheduleDtoSchema = z.object({
  startDate: calendarDateSchema.nullable(),
  endDate: calendarDateSchema.nullable(),
  counts: z.record(periodTypeSchema, z.number().int().nonnegative()),
});

export const planTrackingMatrixQuerySchema = z.strictObject({
  type: periodTypeSchema,
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
}).refine(
  ({ from, to }) => !from || !to || from <= to,
  { path: ['to'], message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.' },
);

export const trackingMatrixRowDtoSchema = z.object({
  itemId: id,
  fieldId: id,
  fieldName: name,
  goalId: id.nullable(),
  goalName: z.string().nullable(),
  kind: actionItemKindSchema,
  name,
  blockLabel: z.string().nullable(),
  note: z.string().nullable(),
  targetText: z.string().nullable(),
});

export const trackingMatrixCellDtoSchema = z.object({
  itemId: id,
  periodId: id,
  status: actionStatusSchema,
});

export const planTrackingMatrixDtoSchema = z.object({
  periodType: periodTypeSchema,
  schedule: z.object({
    startDate: calendarDateSchema.nullable(),
    endDate: calendarDateSchema.nullable(),
  }),
  periods: z.array(planPeriodDtoSchema),
  items: z.array(trackingMatrixRowDtoSchema),
  statuses: z.array(trackingMatrixCellDtoSchema),
});

export type ActionStatus = z.infer<typeof actionStatusSchema>;
export type ActionTargetMap = z.infer<typeof actionTargetMapSchema>;
export type ActionFieldInput = z.infer<typeof actionFieldInputSchema>;
export type ActionGoalCreate = z.infer<typeof actionGoalCreateSchema>;
export type ActionGoalUpdate = z.infer<typeof actionGoalUpdateSchema>;
export type ActionCreate = z.infer<typeof actionCreateSchema>;
export type ActionUpdate = z.infer<typeof actionUpdateSchema>;
export type ActionFieldDto = z.infer<typeof actionFieldDtoSchema>;
export type ActionGoalDto = z.infer<typeof actionGoalDtoSchema>;
export type ActionDto = z.infer<typeof actionDtoSchema>;
export type ActionPlanDto = z.infer<typeof actionPlanDtoSchema>;
export type ActionPlanImportRow = z.infer<typeof actionPlanImportRowSchema>;
export type ActionPlanImportInput = z.infer<typeof actionPlanImportSchema>;
export type ActionPlanImportResultDto = z.infer<typeof actionPlanImportResultSchema>;
export type PlanScheduleInput = z.infer<typeof planScheduleInputSchema>;
export type PlanScheduleDto = z.infer<typeof planScheduleDtoSchema>;
export type PlanTrackingMatrixQuery = z.infer<typeof planTrackingMatrixQuerySchema>;
export type TrackingMatrixRowDto = z.infer<typeof trackingMatrixRowDtoSchema>;
export type TrackingMatrixCellDto = z.infer<typeof trackingMatrixCellDtoSchema>;
export type PlanTrackingMatrixDto = z.infer<typeof planTrackingMatrixDtoSchema>;
export type TrackingRowDto = z.infer<typeof trackingRowDtoSchema>;
export type PlanTrackingDto = z.infer<typeof planTrackingDtoSchema>;
export type ActionStatusDto = z.infer<typeof actionStatusDtoSchema>;
export type QuarterlyActionDto = z.infer<typeof quarterlyActionDtoSchema>;
