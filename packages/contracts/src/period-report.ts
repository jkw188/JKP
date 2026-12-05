import { z } from 'zod';
import { planTrackingQuerySchema, trackingRowDtoSchema } from './action-management';
import { planPeriodDtoSchema, productDtoSchema } from './quarterly-planning';

export const periodReportQuerySchema = planTrackingQuerySchema;

const count = z.int().nonnegative();
const actionCountsSchema = z.object({
  total: count,
  newCount: count,
  partial: count,
  finished: count,
  rest: count,
  unrecorded: count,
  eligible: count,
  completionPercent: z.number().min(0).max(100).nullable(),
});

const fieldSummarySchema = actionCountsSchema.extend({
  fieldId: z.guid(),
  fieldName: z.string(),
});
const fieldReviewSchema = trackingRowDtoSchema.extend({ kind: z.literal('FIELD_REVIEW') });
const actionSummarySchema = actionCountsSchema.extend({
  byField: z.array(fieldSummarySchema),
  fieldReviews: z.array(fieldReviewSchema),
});
const logSummarySchema = z.object({ logCount: count, actionsWithLogs: count });
const reportProductSchema = productDtoSchema.extend({ linkedActionCount: count });
const quarterProductsSchema = z.object({
  items: z.array(reportProductSchema),
  productCount: count,
  productsWithLinks: count,
});

function reportSection<T extends z.ZodType>(data: T) {
  return z.union([
    z.strictObject({ state: z.literal('OK'), data }),
    z.strictObject({ state: z.enum(['UNAVAILABLE', 'ERROR', 'NOT_APPLICABLE']) }),
  ]);
}

export const periodReportSchema = z.object({
  period: planPeriodDtoSchema,
  actionSummary: reportSection(actionSummarySchema),
  actionLogs: reportSection(logSummarySchema),
  quarterProducts: reportSection(quarterProductsSchema),
});

export type ReportSection<T> =
  | { state: 'OK'; data: T }
  | { state: 'UNAVAILABLE' | 'ERROR' | 'NOT_APPLICABLE' };
export type ActionReportCounts = z.infer<typeof actionCountsSchema>;
export type ActionReportSummary = z.infer<typeof actionSummarySchema>;
export type ActionLogReportSummary = z.infer<typeof logSummarySchema>;
export type QuarterReportProduct = z.infer<typeof reportProductSchema>;
export type PeriodReportDto = z.infer<typeof periodReportSchema>;
