import { z } from 'zod';

const timeZoneSchema = z.string().trim().refine(value => {
  if (!/^[a-z]/i.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Múi giờ IANA không hợp lệ.');

export const effectivePreferencesSchema = z.strictObject({
  timeZone: timeZoneSchema,
  focusMinutes: z.number().int().min(1).max(120),
  shortBreakMinutes: z.number().int().min(1).max(60),
  longBreakMinutes: z.number().int().min(1).max(60),
});

export const preferencesUpdateSchema = z.strictObject({
  timeZone: timeZoneSchema.nullish(),
  focusMinutes: effectivePreferencesSchema.shape.focusMinutes.nullish(),
  shortBreakMinutes: effectivePreferencesSchema.shape.shortBreakMinutes.nullish(),
  longBreakMinutes: effectivePreferencesSchema.shape.longBreakMinutes.nullish(),
}).refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một tùy chọn.');

export type EffectivePreferences = z.infer<typeof effectivePreferencesSchema>;
export type PreferencesUpdate = z.infer<typeof preferencesUpdateSchema>;
