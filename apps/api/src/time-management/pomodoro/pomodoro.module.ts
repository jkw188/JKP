import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../../user-preferences/user-preferences.module';
import { PomodoroController } from './pomodoro.controller';
import { PomodoroClock, PomodoroService } from './pomodoro.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [PomodoroController],
  providers: [PomodoroClock, PomodoroService],
})
export class PomodoroModule {}
