import { z } from 'zod';
import { periodTypeSchema, planPeriodDtoSchema } from './quarterly-planning';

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
export type TrackingRowDto = z.infer<typeof trackingRowDtoSchema>;
export type PlanTrackingDto = z.infer<typeof planTrackingDtoSchema>;
export type ActionStatusDto = z.infer<typeof actionStatusDtoSchema>;
export type QuarterlyActionDto = z.infer<typeof quarterlyActionDtoSchema>;
