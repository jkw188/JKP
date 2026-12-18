import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  blockingWeekdays, calendarDateFormatter, type BlockingSlot, type BlockingTime, type TodayBlocking,
  type TodayBlockingUpdate,
} from '@jkp/contracts';
import { PrismaService } from '../../database/prisma.service';
import { UserPreferencesService } from '../../user-preferences/user-preferences.service';
import { checkSlots, rejectOverlaps } from './blocking.service';

const slotSelection = {
  startMinute: true, endMinute: true, blockId: true, note: true, block: { select: { name: true } },
} satisfies Prisma.BlockTimeSelect;
const readOptions = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

function toTime({ startMinute, endMinute, blockId, note }: {
  startMinute: number; endMinute: number; blockId: string; note: string | null;
}): BlockingTime {
  return { startMinute, endMinute, blockId, ...(note === null ? {} : { note }) };
}

@Injectable()
export class TodayBlockingService {
  constructor(private readonly prisma: PrismaService, private readonly preferences: UserPreferencesService) {}

  async context(accountId: string, now = new Date()) {
    const { timeZone } = await this.preferences.getEffective(accountId);
    const date = calendarDateFormatter(timeZone)(now);
    const weekday = blockingWeekdays[(new Date(date).getUTCDay() + 6) % blockingWeekdays.length];
    return { timeZone, date, weekday, dayDate: new Date(date) };
  }

  async read(accountId: string, now = new Date()): Promise<TodayBlocking> {
    const { timeZone, date, weekday, dayDate } = await this.context(accountId, now);
    const [override, fallback] = await this.prisma.$transaction([
      this.prisma.todayBlockingDay.findUnique({
        where: { accountId_date: { accountId, date: dayDate } },
        select: { slots: { orderBy: { startMinute: 'asc' }, select: slotSelection } },
      }),
      this.prisma.blockTime.findMany({
        where: { accountId, weekday }, orderBy: { startMinute: 'asc' }, select: slotSelection,
      }),
    ], readOptions);
    return {
      date, weekday, timeZone, customized: Boolean(override),
      slots: (override?.slots ?? fallback).map(toTime),
    };
  }

  /** Slots of today with block names, used by the dashboard. */
  async readLabelled(accountId: string, selectedDate?: string, now = new Date()) {
    const context = await this.context(accountId, now);
    const { timeZone } = context;
    const date = selectedDate ?? context.date;
    const dayDate = new Date(date);
    const weekday = blockingWeekdays[(dayDate.getUTCDay() + 6) % blockingWeekdays.length];
    const [override, fallback] = await this.prisma.$transaction([
      this.prisma.todayBlockingDay.findUnique({
        where: { accountId_date: { accountId, date: dayDate } },
        select: { slots: { orderBy: { startMinute: 'asc' }, select: slotSelection } },
      }),
      this.prisma.blockTime.findMany({
        where: { accountId, weekday }, orderBy: { startMinute: 'asc' }, select: slotSelection,
      }),
    ], readOptions);
    const slots: BlockingSlot[] = (override?.slots ?? fallback).map(({ block, note, startMinute, endMinute }) => ({
      startMinute, endMinute, label: block.name, ...(note === null ? {} : { note }),
    }));
    return { date, weekday, timeZone, slots };
  }

  async replace(accountId: string, input: TodayBlockingUpdate): Promise<TodayBlocking> {
    const { slots, issues } = checkSlots(input.slots);
    rejectOverlaps(issues);
    const { dayDate } = await this.context(accountId);
    const blockIds = [...new Set(slots.map(slot => slot.blockId))];
    await this.prisma.$transaction(async tx => {
      const owned = await tx.block.findMany({ where: { accountId, id: { in: blockIds } }, select: { id: true } });
      const allowed = new Set(owned.map(block => block.id));
      const invalid = slots.flatMap((slot, index) => allowed.has(slot.blockId) ? [] : [{
        index, field: 'blockId', message: 'Khối không có trong danh mục của bạn.',
      }]);
      if (invalid.length) throw new BadRequestException({ statusCode: 400, message: 'Có khối không hợp lệ.', issues: invalid });
      await tx.todayBlockingDay.upsert({
        where: { accountId_date: { accountId, date: dayDate } }, create: { accountId, date: dayDate }, update: {},
      });
      await tx.todayBlockTime.deleteMany({ where: { accountId, date: dayDate } });
      if (slots.length) {
        await tx.todayBlockTime.createMany({
          data: slots.map(({ note, ...slot }) => ({ ...slot, note: note ?? null, accountId, date: dayDate })),
        });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return this.read(accountId);
  }

  async reset(accountId: string): Promise<TodayBlocking> {
    const { dayDate } = await this.context(accountId);
    await this.prisma.todayBlockingDay.deleteMany({ where: { accountId, date: dayDate } });
    return this.read(accountId);
  }
}
