import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../../user-preferences/user-preferences.module';
import { BlockingModule } from '../blocking/blocking.module';
import { TimetableController } from './timetable.controller';
import { TimetableService } from './timetable.service';

@Module({
  imports: [BlockingModule, UserPreferencesModule],
  controllers: [TimetableController],
  providers: [TimetableService],
})
export class TimetableModule {}
