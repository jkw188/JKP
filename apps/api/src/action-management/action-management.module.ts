import { Module } from '@nestjs/common';
import { ActionPlanController } from './action-plan.controller';
import { ActionPlanService } from './action-plan.service';
import { PlanPeriodsController } from './plan-periods.controller';
import { PlanPeriodsService } from './plan-periods.service';
import { PlanTrackingController } from './plan-tracking.controller';
import { PlanTrackingService } from './plan-tracking.service';
import { TaskAssignmentsController } from './task-assignments.controller';
import { TaskAssignmentsService } from './task-assignments.service';

@Module({
  controllers: [ActionPlanController, PlanPeriodsController, PlanTrackingController, TaskAssignmentsController],
  providers: [ActionPlanService, PlanPeriodsService, PlanTrackingService, TaskAssignmentsService],
  exports: [PlanPeriodsService, PlanTrackingService],
})
export class ActionManagementModule {}
