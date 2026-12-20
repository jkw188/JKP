import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  calendarDateFormatter, type ActivePomodoroSession, type EffectivePreferences, type EndedPomodoroSession,
  type PomodoroBlockRef, type PomodoroBlockStats, type PomodoroCommand, type PomodoroDay, type PomodoroStart,
  type PomodoroTimerState, type PomodoroTracking, type PomodoroTrackingQuery, type PomodoroType,
} from '@jkp/contracts';
import { PrismaService } from '../../database/prisma.service';
import { UserPreferencesService } from '../../user-preferences/user-preferences.service';
import { ensureDefaultBlocks } from '../blocking/blocking.service';

@Injectable()
export class PomodoroClock {
  now(): Date {
    return new Date();
  }
}

const sessionInclude = {
  blockLinks: {
    orderBy: [{ position: 'asc' }, { blockId: 'asc' }],
    select: { block: { select: { id: true, code: true, name: true } } },
  },
} as const satisfies Prisma.PomodoroSessionInclude;

type SessionWithBlocks = Prisma.PomodoroSessionGetPayload<{ include: typeof sessionInclude }>;
type Cycle = { nextType: PomodoroType; focusInCycle: number };
type TimerSnapshot = { active: SessionWithBlocks | null; cycle: Cycle; now: Date };

const initialCycle: Cycle = { nextType: 'FOCUS', focusInCycle: 0 };
const minutesField = {
  FOCUS: 'focusMinutes', SHORT_BREAK: 'shortBreakMinutes', LONG_BREAK: 'longBreakMinutes',
} as const satisfies Record<PomodoroType, keyof EffectivePreferences>;
const dayMilliseconds = 86_400_000;
const continueGraceMilliseconds = 3 * 60_000;
export const presenceTimeoutMilliseconds = 150_000;

function extractBlocks(session: SessionWithBlocks): PomodoroBlockRef[] {
  return session.blockLinks.map(link => link.block);
}

function activeDto(session: SessionWithBlocks): ActivePomodoroSession {
  const { id, accountId, type, status, durationSeconds, deadlineAt, remainingMilliseconds } = session;
  const blocks = extractBlocks(session);
  if (status === 'RUNNING' && deadlineAt) {
    return {
      id, accountId, type, blocks, durationSeconds, status: 'RUNNING',
      deadlineAt: deadlineAt.toISOString(), remainingMilliseconds: null, elapsedMilliseconds: null, endedAt: null,
    };
  }
  if (status === 'PAUSED' && remainingMilliseconds !== null) {
    return {
      id, accountId, type, blocks, durationSeconds, status: 'PAUSED',
      deadlineAt: null, remainingMilliseconds, elapsedMilliseconds: null, endedAt: null,
    };
  }
  throw new Error('Invalid active Pomodoro session');
}

function endedDto(session: SessionWithBlocks): EndedPomodoroSession {
  const { id, accountId, type, status, durationSeconds, elapsedMilliseconds, endedAt } = session;
  const blocks = extractBlocks(session);
  if ((status === 'COMPLETED' || status === 'STOPPED') && endedAt) {
    return {
      id, accountId, type, blocks, durationSeconds, elapsedMilliseconds,
      status, deadlineAt: null, remainingMilliseconds: null, endedAt: endedAt.toISOString(),
    };
  }
  throw new Error('Invalid ended Pomodoro session');
}

function timerDto({ active, cycle, now }: TimerSnapshot): PomodoroTimerState {
  const fields = { focusInCycle: cycle.focusInCycle, serverNow: now.toISOString() };
  return active
    ? { ...fields, activeSession: activeDto(active), nextType: null }
    : { ...fields, activeSession: null, nextType: cycle.nextType };
}

function elapsedAt(session: SessionWithBlocks, status: 'COMPLETED' | 'STOPPED', endedAt: Date) {
  const planned = session.durationSeconds * 1_000;
  if (status === 'COMPLETED') return planned;
  const remaining = session.status === 'PAUSED'
    ? session.remainingMilliseconds ?? 0
    : (session.deadlineAt?.getTime() ?? endedAt.getTime()) - endedAt.getTime();
  return Math.min(planned, Math.max(0, planned - remaining));
}

function focusedMsForSession(item: EndedPomodoroSession) {
  if (item.type !== 'FOCUS') return 0;
  return item.elapsedMilliseconds ?? (item.status === 'COMPLETED' ? item.durationSeconds * 1_000 : 0);
}

function aggregateByBlock(
  items: EndedPomodoroSession[],
  catalogBlocks: PomodoroBlockRef[] = [],
): PomodoroBlockStats[] {
  const map = new Map<string, PomodoroBlockStats>();
  for (const block of catalogBlocks) {
    map.set(block.id, {
      block,
      focusCount: 0,
      stoppedCount: 0,
      totalSessions: 0,
      focusMinutes: 0,
      focusedMilliseconds: 0,
    });
  }

  for (const item of items) {
    if (item.type !== 'FOCUS') continue;
    const isCompleted = item.status === 'COMPLETED';
    const focusedMs = focusedMsForSession(item);
    const completedMins = isCompleted ? item.durationSeconds / 60 : 0;
    const targets: Array<PomodoroBlockRef | null> = item.blocks.length > 0 ? item.blocks : [null];

    for (const target of targets) {
      const key = target?.id ?? '__UNASSIGNED__';
      const entry = map.get(key) ?? {
        block: target,
        focusCount: 0,
        stoppedCount: 0,
        totalSessions: 0,
        focusMinutes: 0,
        focusedMilliseconds: 0,
      };
      if (isCompleted) entry.focusCount += 1;
      else entry.stoppedCount += 1;
      entry.totalSessions += 1;
      entry.focusMinutes += completedMins;
      entry.focusedMilliseconds += focusedMs;
      map.set(key, entry);
    }
  }

  return [...map.values()].sort((a, b) => {
    if (b.focusedMilliseconds !== a.focusedMilliseconds) return b.focusedMilliseconds - a.focusedMilliseconds;
    if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
    if (!a.block && b.block) return 1;
    if (a.block && !b.block) return -1;
    return (a.block?.code ?? '').localeCompare(b.block?.code ?? '', 'vi');
  });
}

@Injectable()
export class PomodoroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly clock: PomodoroClock,
  ) {}

  async listBlocks(accountId: string): Promise<PomodoroBlockRef[]> {
    await ensureDefaultBlocks(this.prisma, accountId);
    return this.prisma.block.findMany({
      where: { accountId },
      orderBy: [{ code: 'asc' }, { name: 'asc' }],
      select: { id: true, code: true, name: true },
    });
  }

  private async validateBlockIds(tx: Prisma.TransactionClient, accountId: string, rawBlockIds?: string[]) {
    if (!rawBlockIds || rawBlockIds.length === 0) return [];
    const unique = [...new Set(rawBlockIds)];
    const found = await tx.block.findMany({
      where: { accountId, id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException('Có Block không tồn tại trong danh mục khối.');
    }
    return unique;
  }

  private async finish(
    tx: Prisma.TransactionClient, session: SessionWithBlocks, cycle: Cycle,
    status: 'COMPLETED' | 'STOPPED', endedAt: Date,
  ): Promise<Cycle> {
    let nextCycle: Cycle = { nextType: 'FOCUS', focusInCycle: cycle.focusInCycle };
    if (session.type === 'FOCUS' && status === 'COMPLETED') {
      nextCycle = cycle.focusInCycle === 3
        ? { nextType: 'LONG_BREAK', focusInCycle: 0 }
        : { nextType: 'SHORT_BREAK', focusInCycle: cycle.focusInCycle + 1 };
    }
    await tx.pomodoroSession.update({
      where: { id: session.id },
      data: {
        status, endedAt, deadlineAt: null, remainingMilliseconds: null, heartbeatAt: null,
        elapsedMilliseconds: elapsedAt(session, status, endedAt),
      },
    });
    await tx.pomodoroTimer.upsert({
      where: { accountId: session.accountId },
      create: { accountId: session.accountId, ...nextCycle },
      update: nextCycle,
    });
    return nextCycle;
  }

  private async withTimer<T>(
    accountId: string,
    operation: (tx: Prisma.TransactionClient, snapshot: TimerSnapshot) => T | HttpException | Promise<T | HttpException>,
  ): Promise<T> {
    const result = await this.prisma.$transaction(async tx => {
      const accounts = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE
      `;
      if (accounts.length === 0) throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
      const cycle = await tx.pomodoroTimer.findUnique({ where: { accountId } }) ?? initialCycle;
      let active = await tx.pomodoroSession.findFirst({
        where: { accountId, status: { in: ['RUNNING', 'PAUSED'] } },
        include: sessionInclude,
      });
      const now = this.clock.now();
      const { heartbeatAt, deadlineAt } = active ?? {};
      if (active?.status === 'RUNNING' && active.type === 'FOCUS' && heartbeatAt && deadlineAt
        && heartbeatAt < deadlineAt && now.getTime() - heartbeatAt.getTime() > presenceTimeoutMilliseconds) {
        active = await tx.pomodoroSession.update({
          where: { id: active.id },
          data: {
            status: 'PAUSED', deadlineAt: null, heartbeatAt: null,
            remainingMilliseconds: deadlineAt.getTime() - heartbeatAt.getTime(),
          },
          include: sessionInclude,
        });
      }
      if (active?.status === 'RUNNING' && active.deadlineAt && active.deadlineAt <= now) {
        const nextCycle = await this.finish(tx, active, cycle, 'COMPLETED', active.deadlineAt);
        return operation(tx, { active: null, cycle: nextCycle, now });
      }
      return operation(tx, { active, cycle, now });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    if (result instanceof HttpException) throw result;
    return result;
  }

  readTimer(accountId: string) {
    return this.withTimer<PomodoroTimerState>(accountId, (_tx, snapshot) => timerDto(snapshot));
  }

  heartbeat(accountId: string) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      if (snapshot.active?.status !== 'RUNNING') return timerDto(snapshot);
      const active = await tx.pomodoroSession.update({
        where: { id: snapshot.active.id },
        data: { heartbeatAt: snapshot.now },
        include: sessionInclude,
      });
      return timerDto({ ...snapshot, active });
    });
  }

  start(accountId: string, input: PomodoroStart) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      if (snapshot.active || input.type !== snapshot.cycle.nextType) {
        return new ConflictException('Phiên hoặc pha Pomodoro đã thay đổi. Hãy tải lại đồng hồ.');
      }
      return this.create(tx, accountId, snapshot, input);
    });
  }

  private async create(tx: Prisma.TransactionClient, accountId: string, snapshot: TimerSnapshot, input: PomodoroStart) {
    let blockIds: string[] = [];
    if (input.type === 'FOCUS') {
      blockIds = await this.validateBlockIds(tx, accountId, input.blockIds);
    } else {
      await ensureDefaultBlocks(tx, accountId);
      const breakBlock = await tx.block.findUnique({
        where: { accountId_code: { accountId, code: input.type } },
        select: { id: true },
      });
      if (breakBlock) blockIds = [breakBlock.id];
    }
    const preferences = await this.preferences.getEffective(accountId, tx);
    const durationSeconds = preferences[minutesField[input.type]] * 60;
    const now = this.clock.now();
    const active = await tx.pomodoroSession.create({
      data: {
        accountId,
        type: input.type,
        status: 'RUNNING',
        durationSeconds,
        deadlineAt: new Date(now.getTime() + durationSeconds * 1_000),
        ...(blockIds.length > 0 && {
          blockLinks: {
            create: blockIds.map((blockId, position) => ({ blockId, position })),
          },
        }),
      },
      include: sessionInclude,
    });
    return timerDto({ ...snapshot, active, now });
  }

  private async continueAfter(tx: Prisma.TransactionClient, accountId: string, id: string, snapshot: TimerSnapshot) {
    const session = await tx.pomodoroSession.findUnique({ where: { id, accountId }, select: { id: true } });
    if (!session) return new NotFoundException('Không tìm thấy phiên Pomodoro.');
    if (snapshot.active) return timerDto(snapshot);
    const latest = await tx.pomodoroSession.findFirst({
      where: { accountId, endedAt: { not: null } }, orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
    });
    const fresh = latest?.endedAt && snapshot.now.getTime() - latest.endedAt.getTime() <= continueGraceMilliseconds;
    if (latest?.id !== id || latest.status !== 'COMPLETED' || !fresh) return timerDto(snapshot);
    const { nextType } = snapshot.cycle;
    if (nextType !== 'FOCUS') return this.create(tx, accountId, snapshot, { type: nextType });
    const lastFocus = await tx.pomodoroSession.findFirst({
      where: { accountId, type: 'FOCUS' },
      orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      select: { blockLinks: { orderBy: [{ position: 'asc' }, { blockId: 'asc' }], select: { blockId: true } } },
    });
    const blockIds = lastFocus?.blockLinks.map(link => link.blockId) ?? [];
    return this.create(tx, accountId, snapshot, { type: 'FOCUS', ...(blockIds.length > 0 && { blockIds }) });
  }

  updateSessionBlocks(accountId: string, id: string, rawBlockIds: string[]) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      const session = await tx.pomodoroSession.findUnique({
        where: { id, accountId },
        select: { id: true },
      });
      if (!session) return new NotFoundException('Không tìm thấy phiên Pomodoro.');
      const blockIds = await this.validateBlockIds(tx, accountId, rawBlockIds);
      await tx.pomodoroSessionBlock.deleteMany({ where: { accountId, sessionId: id } });
      if (blockIds.length > 0) {
        await tx.pomodoroSessionBlock.createMany({
          data: blockIds.map((blockId, position) => ({ accountId, sessionId: id, blockId, position })),
        });
      }
      if (snapshot.active?.id === id) {
        const refreshed = await tx.pomodoroSession.findUniqueOrThrow({
          where: { id },
          include: sessionInclude,
        });
        return timerDto({ ...snapshot, active: refreshed });
      }
      return timerDto(snapshot);
    });
  }

  command(accountId: string, id: string, command: PomodoroCommand) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      const { active, cycle, now } = snapshot;
      if (command === 'continue') return this.continueAfter(tx, accountId, id, snapshot);
      if (active?.id !== id) {
        const session = await tx.pomodoroSession.findUnique({ where: { id, accountId }, select: { id: true } });
        return session
          ? new ConflictException('Phiên Pomodoro đã kết thúc. Hãy tải lại đồng hồ.')
          : new NotFoundException('Không tìm thấy phiên Pomodoro.');
      }
      if (command === 'stop') {
        const nextCycle = await this.finish(tx, active, cycle, 'STOPPED', now);
        return timerDto({ active: null, cycle: nextCycle, now });
      }

      let data: Prisma.PomodoroSessionUpdateInput;
      if (command === 'pause' && active.status === 'RUNNING' && active.deadlineAt) {
        data = {
          status: 'PAUSED', deadlineAt: null, heartbeatAt: null,
          remainingMilliseconds: active.deadlineAt.getTime() - now.getTime(),
        };
      } else if (command === 'resume' && active.status === 'PAUSED' && active.remainingMilliseconds !== null) {
        data = {
          status: 'RUNNING', remainingMilliseconds: null, heartbeatAt: null,
          deadlineAt: new Date(now.getTime() + active.remainingMilliseconds),
        };
      } else {
        return new ConflictException('Lệnh không phù hợp với trạng thái hiện tại của phiên Pomodoro.');
      }
      const updated = await tx.pomodoroSession.update({ where: { id }, data, include: sessionInclude });
      return timerDto({ ...snapshot, active: updated });
    });
  }

  readDay(accountId: string, requestedDate?: string) {
    return this.withTimer<PomodoroDay>(accountId, async (tx, { now }) => {
      const { timeZone } = await this.preferences.getEffective(accountId, tx);
      const localDate = calendarDateFormatter(timeZone);
      const date = requestedDate ?? localDate(now);
      const utcMidnight = Date.parse(`${date}T00:00:00.000Z`);
      const sessions = await tx.pomodoroSession.findMany({
        where: {
          accountId,
          endedAt: { gte: new Date(utcMidnight - dayMilliseconds), lt: new Date(utcMidnight + 2 * dayMilliseconds) },
        },
        include: sessionInclude,
        orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      });
      const items = sessions
        .filter(session => session.endedAt && localDate(session.endedAt) === date)
        .map(endedDto);

      let focusCount = 0;
      let focusSeconds = 0;
      for (const item of items) {
        if (item.type !== 'FOCUS' || item.status !== 'COMPLETED') continue;
        focusCount += 1;
        focusSeconds += item.durationSeconds;
      }

      return {
        date,
        timeZone,
        items,
        focusCount,
        focusMinutes: focusSeconds / 60,
        byBlock: aggregateByBlock(items),
      };
    });
  }

  readTracking(accountId: string, query: PomodoroTrackingQuery) {
    return this.withTimer<PomodoroTracking>(accountId, async (tx) => {
      const [{ timeZone }, catalogBlocks] = await Promise.all([
        this.preferences.getEffective(accountId, tx),
        tx.block.findMany({
          where: { accountId },
          orderBy: [{ code: 'asc' }, { name: 'asc' }],
          select: { id: true, code: true, name: true },
        }),
      ]);
      const localDate = calendarDateFormatter(timeZone);
      const { from, to } = query;

      const endedAtFilter: Prisma.DateTimeNullableFilter = { not: null };
      if (from) endedAtFilter.gte = new Date(Date.parse(`${from}T00:00:00.000Z`) - dayMilliseconds);
      if (to) endedAtFilter.lt = new Date(Date.parse(`${to}T00:00:00.000Z`) + 2 * dayMilliseconds);

      const sessions = await tx.pomodoroSession.findMany({
        where: {
          accountId,
          type: 'FOCUS',
          status: { in: ['COMPLETED', 'STOPPED'] },
          endedAt: endedAtFilter,
        },
        include: sessionInclude,
        orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      });

      const items = sessions
        .filter(session => {
          if (!session.endedAt) return false;
          const date = localDate(session.endedAt);
          if (from && date < from) return false;
          if (to && date > to) return false;
          return true;
        })
        .map(endedDto);

      let totalFocusCount = 0;
      let totalStoppedCount = 0;
      let totalFocusSeconds = 0;
      let totalFocusedMilliseconds = 0;

      for (const item of items) {
        if (item.status === 'COMPLETED') {
          totalFocusCount += 1;
          totalFocusSeconds += item.durationSeconds;
        } else {
          totalStoppedCount += 1;
        }
        totalFocusedMilliseconds += focusedMsForSession(item);
      }

      return {
        from: from ?? null,
        to: to ?? null,
        timeZone,
        totalFocusCount,
        totalStoppedCount,
        totalFocusMinutes: totalFocusSeconds / 60,
        totalFocusedMilliseconds,
        byBlock: aggregateByBlock(items, catalogBlocks),
      };
    });
  }
}
