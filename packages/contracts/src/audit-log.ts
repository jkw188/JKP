import { z } from 'zod';
import { actionStatusSchema } from './action-management';
import { featureCodeSchema, featureStateSchema } from './feature-policy';
import { calendarDateSchema } from './quarterly-planning';

export const auditScopeSchema = z.enum(['OWN', 'SYSTEM']);
export const auditEventTypeSchema = z.enum(['FEATURE_POLICY_CHANGED', 'ACTION_PERIOD_STATUS_CHANGED']);
export const auditObjectIdSchema = z.union([featureCodeSchema, z.guid()]);
const timestamp = z.iso.datetime({ precision: 3 });
const auditCursorSchema = z.templateLiteral([timestamp, '~', z.uuid()])
  .refine(cursor => !cursor.startsWith('0000-'), 'Mốc phân trang không hợp lệ.');

export const auditListQuerySchema = z.strictObject({
  scope: auditScopeSchema,
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
  eventType: auditEventTypeSchema.optional(),
  objectId: auditObjectIdSchema.optional(),
  cursor: auditCursorSchema.optional(),
  pageSize: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'], message: 'Đến ngày phải từ ngày bắt đầu trở đi.',
});

export const featurePolicyChangedDetailsSchema = z.strictObject({
  featureCode: featureCodeSchema,
  before: featureStateSchema,
  after: featureStateSchema,
  revision: z.number().int().positive(),
});

export const actionPeriodStatusChangedDetailsSchema = z.strictObject({
  itemId: z.guid(),
  periodId: z.guid(),
  before: actionStatusSchema.nullable(),
  after: actionStatusSchema.nullable(),
});

const auditEventFields = {
  id: z.uuid(),
  actorAccountId: z.guid(),
  occurredAt: timestamp,
};

export const auditEventSchema = z.discriminatedUnion('eventType', [
  z.strictObject({
    ...auditEventFields,
    scope: z.literal('SYSTEM'),
    eventType: z.literal('FEATURE_POLICY_CHANGED'),
    objectType: z.literal('FEATURE_POLICY'),
    objectId: featureCodeSchema,
    details: featurePolicyChangedDetailsSchema,
  }),
  z.strictObject({
    ...auditEventFields,
    scope: z.literal('OWN'),
    scopeAccountId: z.guid(),
    eventType: z.literal('ACTION_PERIOD_STATUS_CHANGED'),
    objectType: z.literal('ACTION_PERIOD_STATUS'),
    objectId: z.guid(),
    details: actionPeriodStatusChangedDetailsSchema,
  }),
]);

export const auditListSchema = z.strictObject({
  items: z.array(auditEventSchema),
  nextCursor: auditCursorSchema.optional(),
});

export const auditPageSize = 20;

export type AuditScope = z.infer<typeof auditScopeSchema>;
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;
export type AuditEventDto = z.infer<typeof auditEventSchema>;
export type AuditListDto = z.infer<typeof auditListSchema>;
export type FeaturePolicyChangedDetails = z.infer<typeof featurePolicyChangedDetailsSchema>;
export type ActionPeriodStatusChangedDetails = z.infer<typeof actionPeriodStatusChangedDetailsSchema>;
