import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService } from './audit-log.service';
import { AuditWriterService } from './audit-writer.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [AuditLogController],
  providers: [AuditLogService, AuditWriterService],
  exports: [AuditWriterService],
})
export class AuditLogModule {}
