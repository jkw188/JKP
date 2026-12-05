import { Injectable } from '@nestjs/common';
import {
  actionPeriodStatusChangedDetailsSchema, featurePolicyChangedDetailsSchema,
  type ActionPeriodStatusChangedDetails, type FeaturePolicyChangedDetails,
} from '@jkp/contracts';
import type { Prisma } from '@prisma/client';

@Injectable()
export class AuditWriterService {
  async recordFeaturePolicy(
    tx: Prisma.TransactionClient, actorAccountId: string, change: FeaturePolicyChangedDetails,
  ): Promise<void> {
    const details = featurePolicyChangedDetailsSchema.parse(change);
    await tx.auditEvent.create({ data: {
      scope: 'SYSTEM', actorAccountId, eventType: 'FEATURE_POLICY_CHANGED',
      objectType: 'FEATURE_POLICY', objectId: details.featureCode, details,
    } });
  }

  async recordActionStatus(
    tx: Prisma.TransactionClient, actorAccountId: string, change: ActionPeriodStatusChangedDetails,
  ): Promise<void> {
    const details = actionPeriodStatusChangedDetailsSchema.parse(change);
    await tx.auditEvent.create({ data: {
      scope: 'OWN', scopeAccountId: actorAccountId, actorAccountId, eventType: 'ACTION_PERIOD_STATUS_CHANGED',
      objectType: 'ACTION_PERIOD_STATUS', objectId: details.itemId, details,
    } });
  }
}
