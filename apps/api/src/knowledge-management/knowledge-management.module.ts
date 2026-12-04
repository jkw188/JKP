import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { KnowledgeManagementController } from './knowledge-management.controller';
import { KnowledgeManagementService } from './knowledge-management.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [KnowledgeManagementController],
  providers: [KnowledgeManagementService],
})
export class KnowledgeManagementModule {}
