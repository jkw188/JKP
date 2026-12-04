import { z } from 'zod';
import { applicationTimeZone } from './application-date';

const timeZoneSchema = z.string().trim().refine(value => {
  if (!/^[a-z]/i.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Nhập mã múi giờ IANA hợp lệ.').describe('IANA time zone accepted by the runtime');

function minutesSchema(maximum: number) {
  const message = `Nhập số nguyên từ 1 đến ${maximum} phút.`;
  return z.number(message).int(message).min(1, message).max(maximum, message);
}

export const effectivePreferencesSchema = z.strictObject({
  timeZone: timeZoneSchema,
  focusMinutes: minutesSchema(120),
  shortBreakMinutes: minutesSchema(60),
  longBreakMinutes: minutesSchema(60),
});

export const preferencesUpdateSchema = z.strictObject({
  timeZone: timeZoneSchema.nullish(),
  focusMinutes: effectivePreferencesSchema.shape.focusMinutes.nullish(),
  shortBreakMinutes: effectivePreferencesSchema.shape.shortBreakMinutes.nullish(),
  longBreakMinutes: effectivePreferencesSchema.shape.longBreakMinutes.nullish(),
}).refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một tùy chọn.');

export const preferencesInputErrorSchema = z.object({
  statusCode: z.literal(400),
  message: z.string(),
  issues: z.array(z.object({ field: z.string(), message: z.string() })),
});

export type EffectivePreferences = z.infer<typeof effectivePreferencesSchema>;
export type PreferencesUpdate = z.infer<typeof preferencesUpdateSchema>;

export const defaultPreferences = {
  timeZone: applicationTimeZone,
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
} as const satisfies EffectivePreferences;
