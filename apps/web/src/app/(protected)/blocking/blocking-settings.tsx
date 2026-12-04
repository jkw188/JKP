'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  blockingRowIssueSchema, blockingSlotSchema, blockingWeekdays, type BlockingDay, type BlockingWeek,
  type BlockingWeekday,
} from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { BlockingSlotList } from '@/components/blocking-slot-list';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { blockingWeekdayLabels, clockTimeInputSchema, formatBlockingTime } from '@/lib/blocking';

const blockingPath = '/blocking/week';
const inputClass = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700 aria-invalid:border-red-600';
const formSchema = z.object({
  slots: z.array(z.object({
    startMinute: clockTimeInputSchema,
    endMinute: clockTimeInputSchema,
    label: z.string(),
    note: z.string().transform(note => note === '' ? undefined : note).optional(),
  }).pipe(blockingSlotSchema)),
});

function formValues(day: BlockingDay): z.input<typeof formSchema> {
  return { slots: day.slots.map(slot => ({
    startMinute: formatBlockingTime(slot.startMinute),
    endMinute: formatBlockingTime(slot.endMinute),
    label: slot.label,
    note: slot.note ?? '',
  })) };
}

function ErrorNotice({ error }: { error: string | ApiError }) {
  return (
    <p role="alert" className="text-sm text-red-700">
      {typeof error === 'string' ? error : error.message}
      {error instanceof ApiError && error.status === 401 && (
        <> <Link className="font-semibold underline" href="/login">Đăng nhập lại</Link></>
      )}
    </p>
  );
}

export function BlockingSettings({
  canWrite, initialWeekday = 1, initialSlot,
}: { canWrite: boolean; initialWeekday?: BlockingWeekday; initialSlot?: number }) {
  const router = useRouter();
  const [week, setWeek] = useState<BlockingWeek>();
  const [weekday, setWeekday] = useState(initialWeekday);
  const [pendingDay, setPendingDay] = useState<BlockingWeekday>();
  const [loading, setLoading] = useState(true);
  const [error, setErrorNotice] = useState<string | ApiError>();
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState<'stale' | 'loaded'>();
  const focusedSlot = useRef(false);

  const {
    control, register, handleSubmit, reset, setError, setFocus,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<z.input<typeof formSchema>, unknown, z.output<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { slots: [] },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'slots' });

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorNotice(undefined);
    try {
      const current = await api<BlockingWeek>(blockingPath, { signal });
      if (signal?.aborted) return;
      setWeek(current);
      reset(formValues(current.days[initialWeekday - 1]));
    } catch (failure) {
      if (!signal?.aborted) setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [initialWeekday, reset]);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  function openDay(day: BlockingDay) {
    setWeekday(day.weekday);
    reset(formValues(day));
    setPendingDay(undefined);
    setConflict(undefined);
    setErrorNotice(undefined);
  }

  function chooseDay(next: BlockingWeekday) {
    if (!week || next === weekday) return;
    setNotice('');
    if (isDirty) setPendingDay(next);
    else openDay(week.days[next - 1]);
  }

  async function loadLatest() {
    setLoading(true);
    setErrorNotice(undefined);
    try {
      setWeek(await api<BlockingWeek>(blockingPath));
      setConflict('loaded');
    } catch (failure) {
      setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
    } finally {
      setLoading(false);
    }
  }

  const day = week?.days[weekday - 1];

  useEffect(() => {
    if (!canWrite || loading || !day || weekday !== initialWeekday || initialSlot === undefined || focusedSlot.current) return;
    focusedSlot.current = true;
    const index = day.slots.findIndex(slot => slot.startMinute === initialSlot);
    if (index !== -1) setFocus(`slots.${index}.startMinute`);
  }, [canWrite, day, initialSlot, initialWeekday, loading, setFocus, weekday]);

  async function save(input: z.output<typeof formSchema>, next?: BlockingWeekday) {
    if (!week || !day || !canWrite || conflict === 'stale') return;
    setPendingDay(undefined);
    setNotice('');
    setErrorNotice(undefined);
    try {
      const saved = await api<BlockingDay>(`${blockingPath}/${weekday}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: day.revision, slots: input.slots }),
      });
      setWeek({ days: week.days.map(item => item.weekday === weekday ? saved : item) });
      openDay(next ? week.days[next - 1] : saved);
      setNotice(`Đã lưu cấu hình ${blockingWeekdayLabels[weekday]}.`);
      router.refresh();
    } catch (failure) {
      setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
      if (!(failure instanceof ApiError)) return;
      if (failure.status === 409) setConflict('stale');
      const issues = z.array(blockingRowIssueSchema).safeParse(failure.issues);
      if (issues.success) {
        for (const issue of issues.data) {
          if (issue.index < fields.length) {
            setError(`slots.${issue.index}.${issue.field}`, { type: 'server', message: issue.message });
          }
        }
      }
    }
  }

  const busy = loading || isSubmitting;
  const saveDisabled = busy || !isDirty || conflict === 'stale';
  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Thiết lập Blocking</h1>
      <div role="group" aria-label="Chọn thứ" className="flex flex-wrap gap-2">
        {blockingWeekdays.map(value => (
          <Button key={value} type="button" variant={value === weekday ? 'primary' : 'outline'}
            aria-pressed={value === weekday} disabled={busy || !week || pendingDay !== undefined}
            onClick={() => chooseDay(value)}>
            {blockingWeekdayLabels[value]}
          </Button>
        ))}
      </div>
      {loading && <p role="status" className="text-sm text-slate-600">Đang tải cấu hình…</p>}
      {error && <ErrorNotice error={error} />}
      {error && !week && <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>Thử lại</Button>}
      {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
      {week && day && (
        <section aria-labelledby="blocking-day" className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h2 id="blocking-day" className="text-lg font-semibold">{blockingWeekdayLabels[weekday]}</h2>
          {conflict === 'stale' && (
            <Button type="button" variant="outline" disabled={busy} onClick={loadLatest}>
              {error && !(error instanceof ApiError && error.status === 409) ? 'Thử lại' : 'Tải cấu hình mới'}
            </Button>
          )}
          {conflict === 'loaded' && (
            <section aria-label="Cấu hình mới nhất" className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-semibold">Cấu hình mới nhất. Bản đang sửa được giữ bên dưới.</p>
              <BlockingSlotList slots={day.slots} />
              <Button type="button" variant="outline" disabled={busy} onClick={() => openDay(day)}>Dùng cấu hình mới</Button>
            </section>
          )}
          {canWrite ? (
            <form onSubmit={handleSubmit(input => save(input))} noValidate>
              <fieldset disabled={busy || pendingDay !== undefined} className="min-w-0 space-y-4">
                {!fields.length && <p className="text-sm text-slate-600">Chưa có khối giờ.</p>}
                {fields.map((row, index) => {
                  const rowErrors = errors.slots?.[index];
                  const prefix = `blocking-${row.id}`;
                  const inputs = [
                    ['startMinute', 'Bắt đầu', '08:00'],
                    ['endMinute', 'Kết thúc', '24:00'],
                    ['label', 'Nhãn', ''],
                    ['note', 'Ghi chú', ''],
                  ] as const;
                  return (
                    <fieldset key={row.id} className="min-w-0 rounded-lg border border-slate-200 p-3">
                      <legend className="px-1 text-sm font-medium">Khối {index + 1}</legend>
                      <div className="grid items-start gap-3 sm:grid-cols-[6rem_6rem_1fr_1fr]">
                        {inputs.map(([field, label, placeholder]) => {
                          const id = `${prefix}-${field}`;
                          const message = rowErrors?.[field]?.message;
                          const props = {
                            ...register(`slots.${index}.${field}`),
                            className: inputClass,
                            id,
                            'aria-invalid': Boolean(message),
                            'aria-describedby': message ? `${id}-error` : undefined,
                          };
                          return (
                            <div key={field} className="min-w-0">
                              <label className="text-sm font-medium" htmlFor={id}>{label}</label>
                              {field === 'note' ? <textarea {...props} rows={1} /> : <input {...props} placeholder={placeholder} />}
                              {message && <p id={`${id}-error`} className="mt-1 text-sm text-red-700">{message}</p>}
                            </div>
                          );
                        })}
                      </div>
                      <Button type="button" variant="outline" className="mt-3"
                        aria-label={`Xóa khối ${index + 1}`} onClick={() => remove(index)}>Xóa</Button>
                    </fieldset>
                  );
                })}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline"
                    onClick={() => append({ startMinute: '', endMinute: '', label: '', note: '' })}>Thêm khối</Button>
                  <Button type="submit" disabled={saveDisabled}>{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>
                </div>
              </fieldset>
              {pendingDay !== undefined && (
                <div role="group" aria-label="Thay đổi chưa lưu" className="mt-4 space-y-3 rounded-lg bg-amber-50 p-3">
                  <p className="text-sm">Lưu thay đổi của {blockingWeekdayLabels[weekday]} trước khi chuyển sang {blockingWeekdayLabels[pendingDay]}?</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={saveDisabled}
                      onClick={handleSubmit(input => save(input, pendingDay), () => setPendingDay(undefined))}>Lưu rồi chuyển</Button>
                    <Button type="button" variant="outline" disabled={busy}
                      onClick={() => openDay(week.days[pendingDay - 1])}>Bỏ thay đổi</Button>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => setPendingDay(undefined)}>Ở lại</Button>
                  </div>
                </div>
              )}
            </form>
          ) : <BlockingSlotList slots={day.slots} />}
        </section>
      )}
    </section>
  );
}
