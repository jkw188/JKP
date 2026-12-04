import { ConflictException, HttpException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma, type PomodoroSession } from '@prisma/client';
import {
  calendarDateFormatter, type ActivePomodoroSession, type EffectivePreferences, type EndedPomodoroSession,
  type PomodoroCategory, type PomodoroCommand, type PomodoroDay, type PomodoroStart, type PomodoroTimerState,
  type PomodoroType,
} from '@jkp/contracts';
import { PrismaService } from '../../database/prisma.service';
import { UserPreferencesService } from '../../user-preferences/user-preferences.service';

@Injectable()
export class PomodoroClock {
  now(): Date {
    return new Date();
  }
}

type Cycle = { nextType: PomodoroType; focusInCycle: number };
type TimerSnapshot = { active: PomodoroSession | null; cycle: Cycle; now: Date };

const initialCycle: Cycle = { nextType: 'FOCUS', focusInCycle: 0 };
const minutesField = {
  FOCUS: 'focusMinutes', SHORT_BREAK: 'shortBreakMinutes', LONG_BREAK: 'longBreakMinutes',
} as const satisfies Record<PomodoroType, keyof EffectivePreferences>;
const dayMilliseconds = 86_400_000;

function activeDto(session: PomodoroSession): ActivePomodoroSession {
  if (session.status === 'RUNNING' && session.deadlineAt) {
    return { ...session, status: 'RUNNING', deadlineAt: session.deadlineAt.toISOString(), remainingMilliseconds: null, endedAt: null };
  }
  if (session.status === 'PAUSED' && session.remainingMilliseconds !== null) {
    return { ...session, status: 'PAUSED', deadlineAt: null, remainingMilliseconds: session.remainingMilliseconds, endedAt: null };
  }
  throw new Error('Invalid active Pomodoro session');
}

function endedDto(session: PomodoroSession): EndedPomodoroSession {
  const { status, endedAt } = session;
  if ((status === 'COMPLETED' || status === 'STOPPED') && endedAt) {
    return { ...session, status, deadlineAt: null, remainingMilliseconds: null, endedAt: endedAt.toISOString() };
  }
  throw new Error('Invalid ended Pomodoro session');
}

function timerDto({ active, cycle, now }: TimerSnapshot): PomodoroTimerState {
  const fields = { focusInCycle: cycle.focusInCycle, serverNow: now.toISOString() };
  return active
    ? { ...fields, activeSession: activeDto(active), nextType: null }
    : { ...fields, activeSession: null, nextType: cycle.nextType };
}

@Injectable()
export class PomodoroService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly preferences: UserPreferencesService,
    private readonly clock: PomodoroClock,
  ) {}

  private async finish(
    tx: Prisma.TransactionClient, session: PomodoroSession, cycle: Cycle,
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
      data: { status, endedAt, deadlineAt: null, remainingMilliseconds: null },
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
      // Serialize Pomodoro transitions for this account, including the first session.
      const accounts = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR NO KEY UPDATE
      `;
      if (accounts.length === 0) throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
      const cycle = await tx.pomodoroTimer.findUnique({ where: { accountId } }) ?? initialCycle;
      const active = await tx.pomodoroSession.findFirst({
        where: { accountId, status: { in: ['RUNNING', 'PAUSED'] } },
      });
      const now = this.clock.now();
      if (active?.status === 'RUNNING' && active.deadlineAt && active.deadlineAt <= now) {
        const nextCycle = await this.finish(tx, active, cycle, 'COMPLETED', active.deadlineAt);
        return operation(tx, { active: null, cycle: nextCycle, now });
      }
      return operation(tx, { active, cycle, now });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    // An invalid command can still observe and finalize an expired session.
    if (result instanceof HttpException) throw result;
    return result;
  }

  readTimer(accountId: string) {
    return this.withTimer<PomodoroTimerState>(accountId, (_tx, snapshot) => timerDto(snapshot));
  }

  start(accountId: string, input: PomodoroStart) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      if (snapshot.active || input.type !== snapshot.cycle.nextType) {
        return new ConflictException('Phiên hoặc pha Pomodoro đã thay đổi. Hãy tải lại đồng hồ.');
      }
      const preferences = await this.preferences.getEffective(accountId, tx);
      const durationSeconds = preferences[minutesField[input.type]] * 60;
      const now = this.clock.now();
      const active = await tx.pomodoroSession.create({
        data: {
          accountId, type: input.type, status: 'RUNNING', durationSeconds,
          category: input.type === 'FOCUS' ? input.category : undefined,
          deadlineAt: new Date(now.getTime() + durationSeconds * 1_000),
        },
      });
      return timerDto({ ...snapshot, active, now });
    });
  }

  command(accountId: string, id: string, command: PomodoroCommand) {
    return this.withTimer<PomodoroTimerState>(accountId, async (tx, snapshot) => {
      const { active, cycle, now } = snapshot;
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
          status: 'PAUSED', deadlineAt: null,
          remainingMilliseconds: active.deadlineAt.getTime() - now.getTime(),
        };
      } else if (command === 'resume' && active.status === 'PAUSED' && active.remainingMilliseconds !== null) {
        data = {
          status: 'RUNNING', remainingMilliseconds: null,
          deadlineAt: new Date(now.getTime() + active.remainingMilliseconds),
        };
      } else {
        return new ConflictException('Lệnh không phù hợp với trạng thái hiện tại của phiên Pomodoro.');
      }
      const updated = await tx.pomodoroSession.update({ where: { id }, data });
      return timerDto({ ...snapshot, active: updated });
    });
  }

  readDay(accountId: string, requestedDate?: string) {
    return this.withTimer<PomodoroDay>(accountId, async (tx, { now }) => {
      const { timeZone } = await this.preferences.getEffective(accountId, tx);
      const localDate = calendarDateFormatter(timeZone);
      const date = requestedDate ?? localDate(now);
      const utcMidnight = Date.parse(`${date}T00:00:00.000Z`);
      // Narrow the indexed UTC query first, then match the exact local date across offset changes.
      const sessions = await tx.pomodoroSession.findMany({
        where: {
          accountId,
          endedAt: { gte: new Date(utcMidnight - dayMilliseconds), lt: new Date(utcMidnight + 2 * dayMilliseconds) },
        },
        orderBy: [{ endedAt: 'desc' }, { id: 'desc' }],
      });
      const items = sessions
        .filter(session => session.endedAt && localDate(session.endedAt) === date)
        .map(endedDto);

      let focusCount = 0;
      let focusSeconds = 0;
      const totals = new Map<PomodoroCategory | null, { count: number; seconds: number }>();
      for (const item of items) {
        if (item.type !== 'FOCUS' || item.status !== 'COMPLETED') continue;
        focusCount++;
        focusSeconds += item.durationSeconds;
        const total = totals.get(item.category) ?? { count: 0, seconds: 0 };
        total.count++;
        total.seconds += item.durationSeconds;
        totals.set(item.category, total);
      }
      return {
        date, timeZone, items, focusCount, focusMinutes: focusSeconds / 60,
        byCategory: [...totals].map(([category, { count, seconds }]) =>
          ({ category, focusCount: count, focusMinutes: seconds / 60 })),
      };
    });
  }
}
