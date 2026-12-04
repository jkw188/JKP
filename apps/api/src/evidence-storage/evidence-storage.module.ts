import { Module } from '@nestjs/common';
import { ProjectManagementModule } from '../project-management/project-management.module';
import { EvidenceStorageController } from './evidence-storage.controller';
import { EvidenceStorageService } from './evidence-storage.service';

@Module({
  imports: [ProjectManagementModule],
  controllers: [EvidenceStorageController],
  providers: [EvidenceStorageService],
})
export class EvidenceStorageModule {}
