import { Injectable } from '@nestjs/common';
import { blockingWeekdays, calendarDateFormatter, type DashboardBlockingDto } from '@jkp/contracts';
import { BlockingService } from '../time-management/blocking/blocking.service';
import { UserPreferencesService } from '../user-preferences/user-preferences.service';

@Injectable()
export class DashboardService {
  constructor(private readonly blocking: BlockingService, private readonly preferences: UserPreferencesService) {}

  async readBlocking(accountId: string, selectedDate?: string, now = new Date()): Promise<DashboardBlockingDto> {
    const { timeZone } = await this.preferences.getEffective(accountId);
    const date = selectedDate ?? calendarDateFormatter(timeZone)(now);
    const weekday = blockingWeekdays[(new Date(date).getUTCDay() + 6) % blockingWeekdays.length];
    const { slots } = await this.blocking.readDay(accountId, weekday);
    return { date, weekday, timeZone, slots };
  }
}
