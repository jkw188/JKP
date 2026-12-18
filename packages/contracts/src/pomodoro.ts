import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const pomodoroTypeSchema = z.enum(['FOCUS', 'SHORT_BREAK', 'LONG_BREAK']);
export const pomodoroCategorySchema = z.enum(['SAP', 'MERNN', 'MOBILE', 'ENG', 'KOR', 'HSK', 'ADMIN']);
export const pomodoroCommandSchema = z.enum(['pause', 'resume', 'stop', 'continue']);
export const pomodoroHistoryQuerySchema = z.strictObject({ date: calendarDateSchema.optional() });

export const pomodoroStartSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('FOCUS'), category: pomodoroCategorySchema.optional() }),
  z.strictObject({ type: z.enum(['SHORT_BREAK', 'LONG_BREAK']) }),
]);

const sessionFields = z.object({
  id: z.guid(),
  accountId: z.guid(),
  type: pomodoroTypeSchema,
  category: pomodoroCategorySchema.nullable(),
  durationSeconds: z.number().int().positive(),
  /** Actual time spent in the session; null while active and for sessions ended before it was tracked. */
  elapsedMilliseconds: z.number().int().nonnegative().nullable(),
});

const activeSessionSchema = z.discriminatedUnion('status', [
  sessionFields.extend({
    status: z.literal('RUNNING'), deadlineAt: z.iso.datetime(), remainingMilliseconds: z.null(),
    endedAt: z.null(),
  }),
  sessionFields.extend({
    status: z.literal('PAUSED'), deadlineAt: z.null(), remainingMilliseconds: z.number().int().positive(),
    endedAt: z.null(),
  }),
]);

const endedSessionSchema = sessionFields.extend({
  status: z.enum(['COMPLETED', 'STOPPED']),
  deadlineAt: z.null(),
  remainingMilliseconds: z.null(),
  endedAt: z.iso.datetime(),
});

const timerFields = z.object({
  focusInCycle: z.number().int().min(0).max(3),
  serverNow: z.iso.datetime(),
});

export const pomodoroTimerSchema = z.union([
  timerFields.extend({ activeSession: activeSessionSchema, nextType: z.null() }),
  timerFields.extend({ activeSession: z.null(), nextType: pomodoroTypeSchema }),
]);

const totals = z.object({ focusCount: z.number().int().nonnegative(), focusMinutes: z.number().nonnegative() });
const categoryTotals = totals.extend({ category: pomodoroCategorySchema.nullable() });

export const pomodoroDaySchema = totals.extend({
  date: calendarDateSchema,
  timeZone: z.string(),
  items: z.array(endedSessionSchema),
  byCategory: z.array(categoryTotals),
});

export type PomodoroType = z.infer<typeof pomodoroTypeSchema>;
export type PomodoroCategory = z.infer<typeof pomodoroCategorySchema>;
export type PomodoroCommand = z.infer<typeof pomodoroCommandSchema>;
export type PomodoroStart = z.infer<typeof pomodoroStartSchema>;
export type ActivePomodoroSession = z.infer<typeof activeSessionSchema>;
export type EndedPomodoroSession = z.infer<typeof endedSessionSchema>;
export type PomodoroTimerState = z.infer<typeof pomodoroTimerSchema>;
export type PomodoroDay = z.infer<typeof pomodoroDaySchema>;
