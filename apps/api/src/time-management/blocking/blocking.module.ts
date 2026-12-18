import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../../user-preferences/user-preferences.module';
import { BlockingController } from './blocking.controller';
import { BlockingService } from './blocking.service';
import { TodayBlockingService } from './today-blocking.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [BlockingController],
  providers: [BlockingService, TodayBlockingService],
  exports: [BlockingService, TodayBlockingService],
})
export class BlockingModule {}
