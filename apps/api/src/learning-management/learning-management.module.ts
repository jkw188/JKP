import { Module } from '@nestjs/common';
import { LearningManagementController } from './learning-management.controller';
import { LearningManagementService } from './learning-management.service';

@Module({
  controllers: [LearningManagementController],
  providers: [LearningManagementService],
})
export class LearningManagementModule {}
