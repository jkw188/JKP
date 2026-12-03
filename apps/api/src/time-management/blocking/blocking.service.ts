import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  blockingWeekdays, type BlockingDay, type BlockingDayUpdate, type BlockingRowIssue,
  type BlockingSlot, type BlockingWeek, type BlockingWeekday,
} from '@jkp/contracts';
import { PrismaService } from '../../database/prisma.service';

const daySelection = {
  weekday: true,
  revision: true,
  slots: {
    orderBy: { startMinute: 'asc' },
    select: { startMinute: true, endMinute: true, label: true, note: true },
  },
} satisfies Prisma.BlockingDaySelect;

const readOptions = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };
type StoredDay = Prisma.BlockingDayGetPayload<{ select: typeof daySelection }>;

function toDay(weekday: BlockingWeekday, day?: StoredDay | null): BlockingDay {
  return {
    weekday,
    revision: day?.revision ?? 0,
    slots: day?.slots.map(({ note, ...slot }) => note === null ? slot : { ...slot, note }) ?? [],
  };
}

function sortNonOverlappingSlots(slots: BlockingSlot[]): BlockingSlot[] {
  const sorted = slots.map((slot, index) => ({ slot, index }))
    .sort((a, b) => a.slot.startMinute - b.slot.startMinute);
  const overlapping = new Set<number>();
  let latestEnd: (typeof sorted)[number] | undefined;
  for (const entry of sorted) {
    if (latestEnd && entry.slot.startMinute < latestEnd.slot.endMinute) {
      overlapping.add(latestEnd.index);
      overlapping.add(entry.index);
    }
    if (!latestEnd || entry.slot.endMinute > latestEnd.slot.endMinute) latestEnd = entry;
  }
  if (overlapping.size) {
    const issues: BlockingRowIssue[] = [...overlapping].sort((a, b) => a - b).map(index => ({
      index,
      field: 'startMinute',
      message: 'Khối này chồng giờ với khối khác.',
    }));
    throw new UnprocessableEntityException({ statusCode: 422, message: 'Có khối giờ bị chồng lấn.', issues });
  }
  return sorted.map(entry => entry.slot);
}

@Injectable()
export class BlockingService {
  constructor(private readonly prisma: PrismaService) {}

  async readDay(accountId: string, weekday: BlockingWeekday): Promise<BlockingDay> {
    const [day] = await this.prisma.$transaction([
      this.prisma.blockingDay.findUnique({
        where: { accountId_weekday: { accountId, weekday } },
        select: daySelection,
      }),
    ], readOptions);
    return toDay(weekday, day);
  }

  async readWeek(accountId: string): Promise<BlockingWeek> {
    const [days] = await this.prisma.$transaction([
      this.prisma.blockingDay.findMany({ where: { accountId }, select: daySelection }),
    ], readOptions);
    const byWeekday = new Map(days.map(day => [day.weekday, day]));
    return { days: blockingWeekdays.map(weekday => toDay(weekday, byWeekday.get(weekday))) };
  }

  async replaceDay(accountId: string, weekday: BlockingWeekday, input: BlockingDayUpdate): Promise<BlockingDay> {
    const slots = sortNonOverlappingSlots(input.slots);
    const revision = input.revision + 1;
    const dayKey = { accountId, weekday };
    return this.prisma.$transaction(async tx => {
      const updated = input.revision === 0
        ? await tx.blockingDay.createMany({ data: { ...dayKey, revision }, skipDuplicates: true })
        : await tx.blockingDay.updateMany({
          where: { ...dayKey, revision: input.revision },
          data: { revision: { increment: 1 } },
        });
      if (updated.count !== 1) {
        throw new ConflictException('Cấu hình của thứ này đã thay đổi. Tải cấu hình mới trước khi lưu lại.');
      }

      await tx.blockingSlot.deleteMany({ where: dayKey });
      if (slots.length) {
        await tx.blockingSlot.createMany({ data: slots.map(slot => ({ ...slot, ...dayKey })) });
      }
      return { weekday, revision, slots };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }
}
