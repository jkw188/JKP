import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { LearningManagementController } from './learning-management.controller';
import { LearningManagementService } from './learning-management.service';
import { LearningScheduleService } from './learning-schedule.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [LearningManagementController],
  providers: [LearningManagementService, LearningScheduleService],
})
export class LearningManagementModule {}
