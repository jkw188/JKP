import { Module } from '@nestjs/common';
import { BlockingModule } from '../time-management/blocking/blocking.module';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [BlockingModule, UserPreferencesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
