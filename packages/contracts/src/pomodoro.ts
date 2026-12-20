import { z } from 'zod';
import { calendarDateSchema } from './quarterly-planning';

export const pomodoroTypeSchema = z.enum(['FOCUS', 'SHORT_BREAK', 'LONG_BREAK']);
export const pomodoroCommandSchema = z.enum(['pause', 'resume', 'stop', 'continue']);
export const pomodoroHistoryQuerySchema = z.strictObject({ date: calendarDateSchema.optional() });

export const pomodoroBlockRefSchema = z.object({
  id: z.guid(),
  code: z.string(),
  name: z.string(),
});

export const pomodoroStartSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('FOCUS'),
    blockIds: z.array(z.guid()).optional(),
  }),
  z.strictObject({ type: z.enum(['SHORT_BREAK', 'LONG_BREAK']) }),
]);

export const pomodoroBlocksUpdateSchema = z.strictObject({
  blockIds: z.array(z.guid()),
});

export const pomodoroTrackingQuerySchema = z.strictObject({
  from: calendarDateSchema.optional(),
  to: calendarDateSchema.optional(),
}).refine(({ from, to }) => !from || !to || from <= to, {
  path: ['to'],
  message: 'Đến ngày phải từ ngày bắt đầu trở đi.',
});

const sessionFields = z.object({
  id: z.guid(),
  accountId: z.guid(),
  type: pomodoroTypeSchema,
  blocks: z.array(pomodoroBlockRefSchema),
  durationSeconds: z.number().int().positive(),
  /** Actual time spent in the session; null while active and for sessions ended before it was tracked. */
  elapsedMilliseconds: z.number().int().nonnegative().nullable(),
});

const activeSessionSchema = z.discriminatedUnion('status', [
  sessionFields.extend({
    status: z.literal('RUNNING'),
    deadlineAt: z.iso.datetime(),
    remainingMilliseconds: z.null(),
    endedAt: z.null(),
  }),
  sessionFields.extend({
    status: z.literal('PAUSED'),
    deadlineAt: z.null(),
    remainingMilliseconds: z.number().int().positive(),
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

const totals = z.object({
  focusCount: z.number().int().nonnegative(),
  focusMinutes: z.number().nonnegative(),
});

export const pomodoroBlockStatsSchema = totals.extend({
  block: pomodoroBlockRefSchema.nullable(),
  stoppedCount: z.number().int().nonnegative(),
  totalSessions: z.number().int().nonnegative(),
  focusedMilliseconds: z.number().int().nonnegative(),
});

export const pomodoroDaySchema = totals.extend({
  date: calendarDateSchema,
  timeZone: z.string(),
  items: z.array(endedSessionSchema),
  byBlock: z.array(pomodoroBlockStatsSchema),
});

export const pomodoroTrackingSchema = z.object({
  from: calendarDateSchema.nullable(),
  to: calendarDateSchema.nullable(),
  timeZone: z.string(),
  totalFocusCount: z.number().int().nonnegative(),
  totalStoppedCount: z.number().int().nonnegative(),
  totalFocusMinutes: z.number().nonnegative(),
  totalFocusedMilliseconds: z.number().int().nonnegative(),
  byBlock: z.array(pomodoroBlockStatsSchema),
});

export type PomodoroType = z.infer<typeof pomodoroTypeSchema>;
export type PomodoroCommand = z.infer<typeof pomodoroCommandSchema>;
export type PomodoroBlockRef = z.infer<typeof pomodoroBlockRefSchema>;
export type PomodoroStart = z.infer<typeof pomodoroStartSchema>;
export type PomodoroBlocksUpdate = z.infer<typeof pomodoroBlocksUpdateSchema>;
export type PomodoroTrackingQuery = z.infer<typeof pomodoroTrackingQuerySchema>;
export type ActivePomodoroSession = z.infer<typeof activeSessionSchema>;
export type EndedPomodoroSession = z.infer<typeof endedSessionSchema>;
export type PomodoroTimerState = z.infer<typeof pomodoroTimerSchema>;
export type PomodoroBlockStats = z.infer<typeof pomodoroBlockStatsSchema>;
export type PomodoroDay = z.infer<typeof pomodoroDaySchema>;
export type PomodoroTracking = z.infer<typeof pomodoroTrackingSchema>;
