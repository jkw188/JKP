import { randomUUID } from 'node:crypto';
import {
  BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  blockingWeekdays, type BlockingDay, type BlockingDayUpdate, type BlockingRowIssue,
  type Block, type BlockCreate, type BlockingImport, type BlockingImportResult, type BlockingSchedule,
  type BlockingScheduleDay, type BlockingScheduleIssue, type BlockingScheduleUpdate, type BlockingTime,
  type BlockingWeek, type BlockingWeekday,
} from '@jkp/contracts';
import { PrismaService } from '../../database/prisma.service';

const daySelection = {
  weekday: true,
  revision: true,
  slots: {
    orderBy: { startMinute: 'asc' },
    select: { startMinute: true, endMinute: true, blockId: true, note: true, block: { select: { name: true } } },
  },
} satisfies Prisma.BlockingDaySelect;

const readOptions = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };
type StoredDay = Prisma.BlockingDayGetPayload<{ select: typeof daySelection }>;
const blockSelection = { id: true, code: true, name: true, description: true } satisfies Prisma.BlockSelect;
const defaultSystemBlocks = [
  { code: 'SHORT_BREAK', name: 'Nghỉ ngắn', description: 'Khối mặc định cho phiên nghỉ ngắn Pomodoro' },
  { code: 'LONG_BREAK', name: 'Nghỉ dài', description: 'Khối mặc định cho phiên nghỉ dài Pomodoro' },
] as const;
const defaultSystemBlockCodes = new Set<string>(defaultSystemBlocks.map(block => block.code));

export async function ensureDefaultBlocks(db: Prisma.TransactionClient | PrismaService, accountId: string) {
  const existing = await db.block.findMany({
    where: { accountId, code: { in: [...defaultSystemBlockCodes] } },
    select: { code: true },
  });
  const presentCodes = new Set(existing.map(block => block.code));
  const missing = defaultSystemBlocks.filter(block => !presentCodes.has(block.code));
  if (missing.length === 0) return;

  const existingNames = new Set(
    (await db.block.findMany({
      where: { accountId, name: { in: missing.map(block => block.name) } },
      select: { name: true },
    })).map(block => block.name),
  );

  await db.block.createMany({
    data: missing.map(block => ({
      accountId,
      code: block.code,
      name: existingNames.has(block.name) ? `${block.name} (Pomodoro)` : block.name,
      description: block.description,
    })),
    skipDuplicates: true,
  });
}

function rejectBlockWrite(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') throw new ConflictException('Mã hoặc tên khối đã được sử dụng.');
    if (error.code === 'P2025') throw new NotFoundException('Không tìm thấy khối trong danh mục.');
    if (error.code === 'P2003') {
      throw new ConflictException('Khối đang được dùng trong lịch Blocking. Gỡ khối khỏi lịch trước khi xóa.');
    }
  }
  throw error;
}

function withNote<T extends object>(slot: T, note: string | null): T & { note?: string } {
  return note === null ? slot : { ...slot, note };
}

function toDay(weekday: BlockingWeekday, day?: StoredDay | null): BlockingDay {
  return {
    weekday,
    revision: day?.revision ?? 0,
    slots: day?.slots.map(({ note, block, startMinute, endMinute }) =>
      withNote({ startMinute, endMinute, label: block.name }, note)) ?? [],
  };
}

function toScheduleDay(weekday: BlockingWeekday, day?: StoredDay): BlockingScheduleDay {
  return {
    weekday,
    revision: day?.revision ?? 0,
    slots: day?.slots.map(({ note, blockId, startMinute, endMinute }) =>
      withNote({ startMinute, endMinute, blockId }, note)) ?? [],
  };
}

export function checkSlots<T extends { startMinute: number; endMinute: number }>(slots: T[]) {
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
  const issues: BlockingRowIssue[] = [...overlapping].sort((a, b) => a - b).map(index => ({
    index,
    field: 'startMinute',
    message: 'Khối này chồng giờ với khối khác.',
  }));
  return { slots: sorted.map(entry => entry.slot), issues };
}

export function rejectOverlaps(issues: (BlockingRowIssue | BlockingScheduleIssue)[]) {
  if (issues.length) {
    throw new UnprocessableEntityException({ statusCode: 422, message: 'Có khối giờ bị chồng lấn.', issues });
  }
}

function staleSchedule() {
  return new ConflictException({
    statusCode: 409, code: 'BLOCKING_STALE',
    message: 'Lịch đã thay đổi ở nơi khác. Tải lịch mới trước khi lưu lại.',
  });
}

function sameTime(slot: BlockingTime, existing: BlockingTime) {
  return slot.endMinute === existing.endMinute && slot.blockId === existing.blockId &&
    (slot.note ?? '') === (existing.note ?? '');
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
    const byWeekday = await this.readDays(accountId);
    return { days: blockingWeekdays.map(weekday => toDay(weekday, byWeekday.get(weekday))) };
  }

  async readSchedule(accountId: string): Promise<BlockingSchedule> {
    const byWeekday = await this.readDays(accountId);
    return { days: blockingWeekdays.map(weekday => toScheduleDay(weekday, byWeekday.get(weekday))) };
  }

  private async readDays(accountId: string) {
    const [days] = await this.prisma.$transaction([
      this.prisma.blockingDay.findMany({ where: { accountId }, select: daySelection }),
    ], readOptions);
    return new Map(days.map(day => [day.weekday, day]));
  }

  async replaceDay(accountId: string, weekday: BlockingWeekday, input: BlockingDayUpdate): Promise<BlockingDay> {
    const { slots, issues } = checkSlots(input.slots);
    rejectOverlaps(issues);
    return this.prisma.$transaction(async tx => {
      const revision = await this.advanceRevision(tx, accountId, weekday, input.revision);
      const names = [...new Set(slots.map(slot => slot.label))].sort();
      if (names.length) {
        await tx.block.createMany({
          data: names.map(name => ({ accountId, name, code: `LEGACY-${randomUUID().toUpperCase()}` })),
          skipDuplicates: true,
        });
      }
      const blocks = await tx.block.findMany({ where: { accountId, name: { in: names } }, select: blockSelection });
      const ids = new Map(blocks.map(block => [block.name, block.id]));
      const times = slots.map(({ label, ...slot }) => {
        const blockId = ids.get(label);
        if (!blockId) throw new ConflictException('Không thể lưu nhãn khối. Vui lòng thử lại.');
        return { ...slot, blockId };
      });
      await this.replaceTimes(tx, accountId, weekday, times);
      return { weekday, revision, slots };
    });
  }

  async replaceSchedule(accountId: string, input: BlockingScheduleUpdate): Promise<BlockingScheduleUpdate> {
    const checked = input.days.map(day => ({ day, ...checkSlots(day.slots) }));
    rejectOverlaps(checked.flatMap(({ day, issues }) =>
      issues.map(issue => ({ ...issue, field: 'startMinute', weekday: day.weekday }))));
    const blockIds = [...new Set(input.days.flatMap(day => day.slots.map(slot => slot.blockId)))];
    return this.prisma.$transaction(async tx => {
      const blocks = await tx.block.findMany({ where: { accountId, id: { in: blockIds } }, select: { id: true } });
      const allowed = new Set(blocks.map(block => block.id));
      const issues = input.days.flatMap(day => day.slots.flatMap((slot, index) => allowed.has(slot.blockId) ? [] : [{
        weekday: day.weekday, index, field: 'blockId', message: 'Khối không có trong danh mục của bạn.',
      }]));
      if (issues.length) {
        throw new BadRequestException({ statusCode: 400, message: 'Có khối không hợp lệ.', issues });
      }
      const days: BlockingScheduleDay[] = [];
      for (const { day, slots } of checked.sort((a, b) => a.day.weekday - b.day.weekday)) {
        const revision = await this.advanceRevision(tx, accountId, day.weekday, day.revision);
        await this.replaceTimes(tx, accountId, day.weekday, slots);
        days.push({ weekday: day.weekday, revision, slots });
      }
      return { days };
    });
  }

  async importSchedule(accountId: string, input: BlockingImport): Promise<BlockingImportResult> {
    const checked = input.days.map(day => ({ day, ...checkSlots(day.slots) }))
      .sort((a, b) => a.day.weekday - b.day.weekday);
    rejectOverlaps(checked.flatMap(({ day, issues }) => issues.map(issue => ({ ...issue, weekday: day.weekday }))));

    try {
      return await this.prisma.$transaction(async tx => {
        const stored = await tx.blockingDay.findMany({ where: { accountId }, select: daySelection });
        const byWeekday = new Map(stored.map(day => [day.weekday, day]));
        if (checked.some(({ day }) => (byWeekday.get(day.weekday)?.revision ?? 0) !== day.revision)) {
          throw staleSchedule();
        }
        const ids = await this.importBlocks(tx, accountId, input);
        const days: BlockingScheduleDay[] = [];
        for (const { day, slots } of checked) {
          const times = slots.map(({ blockCode, ...slot }) => {
            const blockId = ids.get(blockCode);
            if (!blockId) throw new BadRequestException(`Không tìm thấy mã khối “${blockCode}” trong danh mục.`);
            return { ...slot, blockId };
          });
          const current = toScheduleDay(day.weekday, byWeekday.get(day.weekday));
          days.push(await this.importTimes(tx, accountId, current, times));
        }
        const blocks = await tx.block.findMany({ where: { accountId }, orderBy: { code: 'asc' }, select: blockSelection });
        return { schedule: { days }, blocks };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') throw staleSchedule();
      throw error;
    }
  }

  private async importBlocks(tx: Prisma.TransactionClient, accountId: string, input: BlockingImport) {
    const blocks = await tx.block.findMany({ where: { accountId }, select: blockSelection });
    const byCode = new Map(blocks.map(block => [block.code, block]));
    const suppliedCodes = new Set([
      ...input.blocks.map(block => block.code), ...input.days.flatMap(day => day.slots.map(slot => slot.blockCode)),
    ]);
    const legacyByName = new Map(blocks.filter(block =>
      /^LEGACY-(?:\d+|[A-F0-9-]{36})$/.test(block.code) && !suppliedCodes.has(block.code))
      .map(block => [block.name, block]));

    for (const { code, name, description, createOnly } of [...input.blocks].sort((a, b) => a.code.localeCompare(b.code))) {
      const existing = byCode.get(code);
      if (existing && createOnly) continue;
      const legacy = existing ? undefined : legacyByName.get(name) ?? legacyByName.get(code);
      const current = existing ?? legacy;
      const data = { code, name, description: createOnly ? current?.description ?? null : description || null };
      if (current?.code === code && current.name === name && current.description === data.description) continue;

      try {
        const saved = current
          ? await tx.block.update({ where: { accountId_id: { accountId, id: current.id } }, data, select: blockSelection })
          : await tx.block.create({ data: { ...data, accountId }, select: blockSelection });
        if (legacy) {
          legacyByName.delete(legacy.name);
          byCode.delete(legacy.code);
        }
        byCode.set(code, saved);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException(`Mã hoặc tên của khối “${code}” đã được sử dụng. Kiểm tra sheet Danh mục khối.`);
        }
        rejectBlockWrite(error);
      }
    }
    return new Map([...byCode].map(([code, block]) => [code, block.id]));
  }

  private async importTimes(
    tx: Prisma.TransactionClient, accountId: string, day: BlockingScheduleDay, slots: BlockingTime[],
  ): Promise<BlockingScheduleDay> {
    const current = new Map(day.slots.map(slot => [slot.startMinute, slot]));
    const added: BlockingTime[] = [];
    const changed: BlockingTime[] = [];
    for (const slot of slots) {
      const existing = current.get(slot.startMinute);
      if (!existing) added.push(slot);
      else if (!sameTime(slot, existing)) changed.push(slot);
      current.delete(slot.startMinute);
    }
    if (!current.size && !added.length && !changed.length) return day;

    const dayKey = { accountId, weekday: day.weekday };
    const revision = await this.advanceRevision(tx, accountId, day.weekday, day.revision);
    if (current.size) {
      await tx.blockTime.deleteMany({ where: { ...dayKey, startMinute: { in: [...current.keys()] } } });
    }
    for (const { startMinute, note, ...fields } of changed) {
      await tx.blockTime.update({
        where: { accountId_weekday_startMinute: { ...dayKey, startMinute } },
        data: { ...fields, note: note ?? null },
      });
    }
    if (added.length) await tx.blockTime.createMany({ data: added.map(slot => ({ ...slot, ...dayKey })) });
    return { ...day, revision, slots };
  }

  async readBlocks(accountId: string): Promise<Block[]> {
    await ensureDefaultBlocks(this.prisma, accountId);
    return this.prisma.block.findMany({ where: { accountId }, orderBy: { code: 'asc' }, select: blockSelection });
  }

  async createBlock(accountId: string, input: BlockCreate): Promise<Block> {
    try {
      return await this.prisma.block.create({
        data: { ...input, description: input.description || null, accountId }, select: blockSelection,
      });
    } catch (error) {
      rejectBlockWrite(error);
    }
  }

  async updateBlock(accountId: string, id: string, input: BlockCreate): Promise<Block> {
    try {
      return await this.prisma.block.update({
        where: { accountId_id: { accountId, id } },
        data: { ...input, description: input.description || null },
        select: blockSelection,
      });
    } catch (error) {
      rejectBlockWrite(error);
    }
  }

  async deleteBlock(accountId: string, id: string): Promise<void> {
    const existing = await this.prisma.block.findUnique({
      where: { accountId_id: { accountId, id } },
      select: { code: true },
    });
    if (existing && defaultSystemBlockCodes.has(existing.code)) {
      throw new BadRequestException(`Khối mặc định "${existing.code}" không thể xóa.`);
    }
    try {
      await this.prisma.block.delete({ where: { accountId_id: { accountId, id } } });
    } catch (error) {
      rejectBlockWrite(error);
    }
  }

  private async advanceRevision(tx: Prisma.TransactionClient, accountId: string, weekday: BlockingWeekday, current: number) {
    if (current === 2_147_483_647) throw new ConflictException('Không thể tạo phiên bản mới cho thứ này.');
    const revision = current + 1;
    const dayKey = { accountId, weekday };
    const updated = current === 0
      ? await tx.blockingDay.createMany({ data: { ...dayKey, revision }, skipDuplicates: true })
      : await tx.blockingDay.updateMany({ where: { ...dayKey, revision: current }, data: { revision } });
    if (updated.count !== 1) throw staleSchedule();
    return revision;
  }

  private async replaceTimes(tx: Prisma.TransactionClient, accountId: string, weekday: BlockingWeekday, slots: BlockingTime[]) {
    const dayKey = { accountId, weekday };
    await tx.blockTime.deleteMany({ where: dayKey });
    if (slots.length) {
      try {
        await tx.blockTime.createMany({ data: slots.map(slot => ({ ...slot, ...dayKey })) });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
          throw new ConflictException('Danh mục khối đã thay đổi. Tải lịch mới trước khi lưu lại.');
        }
        throw error;
      }
    }
  }
}
