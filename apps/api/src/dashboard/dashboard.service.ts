import { Injectable } from '@nestjs/common';
import { blockingWeekdays, type DashboardBlockingDto } from '@jkp/contracts';
import { BlockingService } from '../time-management/blocking/blocking.service';

const defaultTimeZone = 'Asia/Ho_Chi_Minh';
const localDateFormatter = new Intl.DateTimeFormat('en', {
  timeZone: defaultTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

function localDate(now: Date): string {
  const { year, month, day } = Object.fromEntries(
    localDateFormatter.formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${year.padStart(4, '0')}-${month}-${day}`;
}

@Injectable()
export class DashboardService {
  constructor(private readonly blocking: BlockingService) {}

  async readBlocking(accountId: string, selectedDate?: string, now = new Date()): Promise<DashboardBlockingDto> {
    const date = selectedDate ?? localDate(now);
    const weekday = blockingWeekdays[(new Date(date).getUTCDay() + 6) % blockingWeekdays.length];
    const { slots } = await this.blocking.readDay(accountId, weekday);
    return { date, weekday, timeZone: defaultTimeZone, slots };
  }
}
