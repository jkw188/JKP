import { Module } from '@nestjs/common';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { FeatureControlModule } from '../feature-control/feature-control.module';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { ActionLogsController } from './action-logs.controller';
import { ActionLogsService } from './action-logs.service';
import { ActionPlanController } from './action-plan.controller';
import { ActionPlanService } from './action-plan.service';
import { PlanPeriodsController } from './plan-periods.controller';
import { PlanPeriodsService } from './plan-periods.service';
import { PlanTrackingController } from './plan-tracking.controller';
import { PlanTrackingService } from './plan-tracking.service';
import { TaskAssignmentsController } from './task-assignments.controller';
import { TaskAssignmentsService } from './task-assignments.service';

@Module({
  imports: [UserPreferencesModule, AuditLogModule, FeatureControlModule],
  controllers: [
    ActionPlanController, ActionLogsController, PlanPeriodsController, PlanTrackingController, TaskAssignmentsController,
  ],
  providers: [ActionPlanService, ActionLogsService, PlanPeriodsService, PlanTrackingService, TaskAssignmentsService],
  exports: [ActionLogsService, PlanPeriodsService, PlanTrackingService],
})
export class ActionManagementModule {}
