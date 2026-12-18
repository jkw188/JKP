import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { EffectiveFeaturesController, FeaturePolicyController } from './feature-policy.controller';
import { FeaturePolicyService } from './feature-policy.service';

@Module({
  imports: [AuditLogModule],
  controllers: [EffectiveFeaturesController, FeaturePolicyController],
  providers: [FeaturePolicyService],
  exports: [FeaturePolicyService],
})
export class FeatureControlModule {}
