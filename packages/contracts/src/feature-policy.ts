import { z } from 'zod';

export const featureCodeSchema = z.enum(['ACTION_LOG']);
export const featureStateSchema = z.enum(['ENABLED', 'LOCKED', 'DISABLED']);

export const featurePolicyUpdateSchema = z.strictObject({
  state: featureStateSchema,
  revision: z.number().int().min(0).max(2_147_483_647),
});

export const featurePolicySchema = featurePolicyUpdateSchema.extend({
  featureCode: featureCodeSchema,
  updatedAt: z.iso.datetime().optional(),
  updatedByAccountId: z.guid().optional(),
});

export const effectiveFeatureSchema = z.object({
  featureCode: featureCodeSchema,
  state: featureStateSchema,
  canRead: z.boolean(),
  canWrite: z.boolean(),
});

export const featureAccessErrorSchema = z.object({
  statusCode: z.number().int(),
  code: z.enum(['FEATURE_DISABLED', 'FEATURE_LOCKED']),
  message: z.string(),
});

export type FeaturePolicy = z.infer<typeof featurePolicySchema>;
export type FeaturePolicyUpdate = z.infer<typeof featurePolicyUpdateSchema>;
export type FeatureState = z.infer<typeof featureStateSchema>;
export type EffectiveFeature = z.infer<typeof effectiveFeatureSchema>;
