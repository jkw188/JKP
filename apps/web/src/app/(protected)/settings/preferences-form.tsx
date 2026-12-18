'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  defaultPreferences, effectivePreferencesSchema, preferencesInputErrorSchema,
  type EffectivePreferences, type PreferencesUpdate,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const durationFields = [
  { name: 'focusMinutes', label: 'Tập trung', maximum: 120 },
  { name: 'shortBreakMinutes', label: 'Nghỉ ngắn', maximum: 60 },
  { name: 'longBreakMinutes', label: 'Nghỉ dài', maximum: 60 },
] as const;

export function PreferencesForm({ preferences, timeZones }: {
  preferences: EffectivePreferences;
  timeZones: string[];
}) {
  const router = useRouter();
  const [restoreDefaults, setRestoreDefaults] = useState(false);
  const [saved, setSaved] = useState(false);
  const {
    register, reset, setError, handleSubmit, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<EffectivePreferences>({
    resolver: zodResolver(effectivePreferencesSchema),
    defaultValues: preferences,
  });

  const submit = handleSubmit(async input => {
    if (!isDirty && !restoreDefaults) return;
    function value<K extends keyof EffectivePreferences>(field: K): PreferencesUpdate[K] {
      if (restoreDefaults && input[field] === defaultPreferences[field]) return null;
      if (restoreDefaults || dirtyFields[field]) return input[field];
    }
    const patch: PreferencesUpdate = {
      timeZone: value('timeZone'),
      focusMinutes: value('focusMinutes'),
      shortBreakMinutes: value('shortBreakMinutes'),
      longBreakMinutes: value('longBreakMinutes'),
    };

    setSaved(false);
    try {
      const updated = await api<EffectivePreferences>('/me/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      reset(updated);
      setRestoreDefaults(false);
      setSaved(true);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        const issues = preferencesInputErrorSchema.shape.issues.safeParse(error.issues);
        if (issues.success) {
          for (const { field, message } of issues.data) {
            if (Object.hasOwn(effectivePreferencesSchema.shape, field)) {
              setError(field as keyof EffectivePreferences, { message });
            }
          }
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form noValidate onSubmit={submit} className="max-w-2xl rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <fieldset disabled={isSubmitting} className="space-y-5">
        <div>
          <label htmlFor="preferences-time-zone" className="mb-2 block text-sm font-semibold">Múi giờ</label>
          <input id="preferences-time-zone" list="preferences-time-zones" className="form-input" autoComplete="off"
            spellCheck={false} defaultValue={preferences.timeZone} aria-invalid={!!errors.timeZone}
            aria-describedby={errors.timeZone ? 'preferences-time-zone-error' : undefined} {...register('timeZone')} />
          <datalist id="preferences-time-zones">
            {timeZones.map(timeZone => <option key={timeZone} value={timeZone} />)}
          </datalist>
          {errors.timeZone && <p id="preferences-time-zone-error" className="mt-1 text-sm text-red-700">{errors.timeZone.message}</p>}
        </div>
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">Thời lượng Pomodoro (phút)</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {durationFields.map(({ name, label, maximum }) => {
              const error = errors[name];
              const id = `preferences-${name}`;
              return (
                <div key={name}>
                  <label htmlFor={id} className="mb-2 block text-sm font-semibold">{label}</label>
                  <input id={id} type="number" min={1} max={maximum} step={1} className="form-input"
                    defaultValue={preferences[name]} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
                    {...register(name, { valueAsNumber: true })} />
                  {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{error.message}</p>}
                </div>
              );
            })}
          </div>
        </div>
        {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        {restoreDefaults && <p role="status" className="text-sm text-slate-600">Bấm Lưu để áp dụng giá trị mặc định.</p>}
        {saved && !isDirty && !restoreDefaults && <p role="status" className="text-sm text-teal-900">Đã lưu tùy chọn cá nhân.</p>}
        <div className="workspace-form-actions">
          <Button type="submit" disabled={!isDirty && !restoreDefaults}>{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>
          <Button type="button" variant="outline" onClick={() => {
            reset(defaultPreferences);
            setRestoreDefaults(true);
            setSaved(false);
          }}>Khôi phục mặc định</Button>
        </div>
      </fieldset>
    </form>
  );
}
