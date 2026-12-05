import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AccountModule } from './account/account.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PrismaModule } from './database/prisma.module';
import { EvidenceStorageModule } from './evidence-storage/evidence-storage.module';
import { FeatureControlModule } from './feature-control/feature-control.module';
import { FinanceModule } from './finance/finance.module';
import { KnowledgeManagementModule } from './knowledge-management/knowledge-management.module';
import { LearningManagementModule } from './learning-management/learning-management.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PersonalReflectionModule } from './personal-reflection/personal-reflection.module';
import { ProjectManagementModule } from './project-management/project-management.module';
import { QuarterlyPlanningModule } from './quarterly-planning/quarterly-planning.module';
import { ReportingModule } from './reporting/reporting.module';
import { BlockingModule } from './time-management/blocking/blocking.module';
import { PomodoroModule } from './time-management/pomodoro/pomodoro.module';
import { TimetableModule } from './time-management/timetable/timetable.module';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
        redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      },
    }),
    PrismaModule,
    AuthModule,
    AccountModule,
    AuditLogModule,
    QuarterlyPlanningModule,
    ProjectManagementModule,
    EvidenceStorageModule,
    FeatureControlModule,
    LearningManagementModule,
    KnowledgeManagementModule,
    FinanceModule,
    NotificationsModule,
    PersonalReflectionModule,
    BlockingModule,
    PomodoroModule,
    TimetableModule,
    DashboardModule,
    ReportingModule,
  ],
})
export class AppModule {}
