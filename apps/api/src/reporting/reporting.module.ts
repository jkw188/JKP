import { Module } from '@nestjs/common';
import { ActionManagementModule } from '../action-management/action-management.module';
import { FeatureControlModule } from '../feature-control/feature-control.module';
import { QuarterlyPlanningModule } from '../quarterly-planning/quarterly-planning.module';
import { PeriodReportController } from './period-report.controller';
import { PeriodReportService } from './period-report.service';

@Module({
  imports: [ActionManagementModule, QuarterlyPlanningModule, FeatureControlModule],
  controllers: [PeriodReportController],
  providers: [PeriodReportService],
})
export class ReportingModule {}
