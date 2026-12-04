import { createHash } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  addCalendarDays, blockingWeekdays, calendarDateFormatter, calendarWeekStart, timetableTimeRangeSchema,
  type TimetableCreate, type TimetableItemDto, type TimetableUpdate, type TimetableWeekDto,
} from '@jkp/contracts';
import { Prisma, type TimetableItem } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { UserPreferencesService } from '../../user-preferences/user-preferences.service';
import { BlockingService } from '../blocking/blocking.service';
import { validateTimetableInput } from './timetable-validation';

function toDto(item: TimetableItem): TimetableItemDto {
  const { id, date, title, startMinute, endMinute, location, note } = item;
  return { id, date: date.toISOString().slice(0, 10), title, startMinute, endMinute, location, note };
}

function itemNotFound() {
  return new NotFoundException('Mục thời khóa biểu không còn khả dụng.');
}

@Injectable()
export class TimetableService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly blocking: BlockingService,
    private readonly preferences: UserPreferencesService,
  ) {}

  async readWeek(
    accountId: string, selectedWeekStart: string | undefined, canReadBlocking: boolean, now = new Date(),
  ): Promise<TimetableWeekDto> {
    const { timeZone } = await this.preferences.getEffective(accountId);
    const weekStart = selectedWeekStart ?? calendarWeekStart(calendarDateFormatter(timeZone)(now));
    const weekEnd = addCalendarDays(weekStart, 6);
    const [rows, blocking] = await Promise.all([
      this.prisma.timetableItem.findMany({
        where: { accountId, date: { gte: new Date(weekStart), lte: new Date(weekEnd) } },
        orderBy: [{ date: 'asc' }, { startMinute: 'asc' }, { id: 'asc' }],
      }),
      canReadBlocking ? this.blocking.readWeek(accountId) : undefined,
    ]);
    const slotsByWeekday = new Map(blocking?.days.map(({ weekday, slots }) => [weekday, slots]));
    return {
      weekStart, weekEnd, timeZone, items: rows.map(toDto),
      blockingByDay: blockingWeekdays.map((weekday, index) => ({
        date: addCalendarDays(weekStart, index), weekday, slots: slotsByWeekday.get(weekday) ?? [],
      })),
    };
  }

  async create(accountId: string, input: TimetableCreate): Promise<{ item: TimetableItemDto; created: boolean }> {
    const { clientRequestId, date, title, startMinute, endMinute } = input;
    const location = input.location || null;
    const note = input.note || null;
    const payloadHash = createHash('sha256')
      .update(JSON.stringify([date, title, startMinute, endMinute, location, note])).digest('hex');

    try {
      const item = await this.prisma.timetableItem.create({
        data: {
          accountId, date: new Date(date), title, startMinute, endMinute, location, note,
          request: { create: { accountId, clientRequestId, payloadHash } },
        },
      });
      return { item: toDto(item), created: true };
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      const request = await this.prisma.timetableRequest.findUnique({
        where: { accountId_clientRequestId: { accountId, clientRequestId } },
        include: { item: true },
      });
      if (!request) throw error;
      if (request.payloadHash !== payloadHash) {
        throw new ConflictException('Mã lần gửi đã dùng với nội dung khác. Hãy tải lại tuần để xem mục đã tạo.');
      }
      if (!request.item) throw itemNotFound();
      return { item: toDto(request.item), created: false };
    }
  }

  async update(accountId: string, id: string, input: TimetableUpdate): Promise<TimetableItemDto> {
    const { date, location, note, ...fields } = input;
    return this.prisma.$transaction(async tx => {
      // Serialize edits so each partial update is validated against the latest saved times.
      const [current] = await tx.$queryRaw<Pick<TimetableItem, 'startMinute' | 'endMinute'>[]>`
        SELECT "startMinute", "endMinute" FROM "TimetableItem"
        WHERE "id" = ${id}::uuid AND "accountId" = ${accountId}::uuid
        FOR UPDATE
      `;
      if (!current) throw itemNotFound();
      validateTimetableInput(timetableTimeRangeSchema, {
        startMinute: fields.startMinute ?? current.startMinute,
        endMinute: fields.endMinute ?? current.endMinute,
      });
      return toDto(await tx.timetableItem.update({
        where: { id, accountId },
        data: {
          ...fields,
          date: date === undefined ? undefined : new Date(date),
          location: location === '' ? null : location,
          note: note === '' ? null : note,
        },
      }));
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  async remove(accountId: string, id: string): Promise<void> {
    const { count } = await this.prisma.timetableItem.deleteMany({ where: { id, accountId } });
    if (!count) throw itemNotFound();
  }
}
