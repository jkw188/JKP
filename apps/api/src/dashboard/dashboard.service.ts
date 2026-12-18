import { Injectable } from '@nestjs/common';
import { type DashboardBlockingDto, type DashboardCurrentBlockingDto } from '@jkp/contracts';
import { TodayBlockingService } from '../time-management/blocking/today-blocking.service';

const upcomingCount = 2;

@Injectable()
export class DashboardService {
  constructor(private readonly today: TodayBlockingService) {}

  /** Today's effective blocking: the today override when present, otherwise the weekday default. */
  readBlocking(accountId: string, selectedDate?: string, now = new Date()): Promise<DashboardBlockingDto> {
    return this.today.readLabelled(accountId, selectedDate, now);
  }

  async readCurrentBlocking(accountId: string, now = new Date()): Promise<DashboardCurrentBlockingDto> {
    const { timeZone, slots } = await this.readBlocking(accountId, undefined, now);
    const formatter = new Intl.DateTimeFormat('en', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const { hour, minute } = Object.fromEntries(
      formatter.formatToParts(now).map(({ type, value }) => [type, value]),
    );
    const currentMinute = Number(hour) * 60 + Number(minute);
    const slot = slots.find(({ startMinute, endMinute }) =>
      startMinute <= currentMinute && currentMinute < endMinute) ?? null;
    const upcoming = slots.filter(({ startMinute }) => startMinute > currentMinute).slice(0, upcomingCount);
    return { slot, upcoming };
  }
}
