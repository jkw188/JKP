import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AccountModule } from './account/account.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PrismaModule } from './database/prisma.module';
import { QuarterlyPlanningModule } from './quarterly-planning/quarterly-planning.module';
import { BlockingModule } from './time-management/blocking/blocking.module';
import { PomodoroModule } from './time-management/pomodoro/pomodoro.module';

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
    QuarterlyPlanningModule,
    BlockingModule,
    PomodoroModule,
    DashboardModule,
  ],
})
export class AppModule {}
