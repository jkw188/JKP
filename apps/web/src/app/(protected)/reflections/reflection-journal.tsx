'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  calendarDateFormatter, calendarDateSchema, reflectionMonthSchema, reflectionRatingLabels, reflectionRatings, reflectionSaveSchema,
  type DailyReflection, type ReflectionDay, type ReflectionMonthDto, type ReflectionSave,
} from '@jkp/contracts';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';

const reflectionsPath = '/reflections';
const textFields = [
  { name: 'gratitudeText', label: 'Điều biết ơn' },
  { name: 'reflectionText', label: 'Tự đánh giá' },
] as const;

function dayLabel(day: string) {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

function formValues(entry: DailyReflection | null): ReflectionSave {
  return {
    gratitudeText: entry?.gratitudeText ?? '', reflectionText: entry?.reflectionText ?? '',
    rating: entry?.rating ?? null, revision: entry?.revision ?? 0,
  };
}

function ErrorNotice({ error }: { error: unknown }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
      <span>{apiMessage(error)}</span>
      {error instanceof ApiError && error.status === 401 && (
        <ButtonLink href="/login" variant="outline" className="min-h-8 px-3 py-1 text-xs">Đăng nhập lại</ButtonLink>
      )}
    </div>
  );
}

function SavedVersion({ entry }: { entry: DailyReflection | null }) {
  const rating = reflectionRatings.find(value => value === entry?.rating);
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold">Bản đã lưu</h3>
      {entry ? (
        <dl className="space-y-2 text-sm">
          {textFields.map(({ name, label }) => (
            <div key={name}>
              <dt className="font-medium">{label}</dt>
              <dd className="whitespace-pre-wrap break-words text-slate-700">{entry[name] ?? 'Để trống'}</dd>
            </div>
          ))}
          <div>
            <dt className="font-medium">Điểm tự đánh giá</dt>
            <dd>{rating ? `${rating} · ${reflectionRatingLabels[rating]}` : 'Không chấm điểm'}</dd>
          </div>
        </dl>
      ) : <p className="text-sm text-slate-700">Ngày này chưa có bản ghi.</p>}
    </div>
  );
}

export function ReflectionJournal({ initialToday, timeZone, canWrite }: {
  initialToday: string; timeZone: string; canWrite: boolean;
}) {
  const [today, setToday] = useState(initialToday);
  const [entryDate, setEntryDate] = useState(initialToday);
  const [month, setMonth] = useState(initialToday.slice(0, 7));
  const [day, setDay] = useState<ReflectionDay>();
  const [monthDays, setMonthDays] = useState<ReflectionMonthDto>();
  const [pendingDate, setPendingDate] = useState<string>();
  const [dateError, setDateError] = useState('');
  const [dayError, setDayError] = useState<unknown>();
  const [monthError, setMonthError] = useState<unknown>();
  const [saveError, setSaveError] = useState<unknown>();
  const [dayRequest, setDayRequest] = useState(0);
  const [monthRequest, setMonthRequest] = useState(0);
  const [saved, setSaved] = useState(false);
  const [conflict, setConflict] = useState<ReflectionDay | null>();
  const [reviewing, setReviewing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const {
    register, reset, setError, handleSubmit, formState: { errors, isDirty, isSubmitting },
  } = useForm<ReflectionSave>({ resolver: zodResolver(reflectionSaveSchema), defaultValues: formValues(null) });

  useEffect(() => {
    const formatToday = calendarDateFormatter(timeZone);
    const refreshToday = () => setToday(formatToday(new Date()));
    const timer = window.setInterval(refreshToday, 30_000);
    window.addEventListener('focus', refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
    };
  }, [timeZone]);

  useEffect(() => {
    const request = new AbortController();
    void api<ReflectionDay>(`${reflectionsPath}/${entryDate}`, { signal: request.signal }).then(result => {
      if (request.signal.aborted) return;
      reset(formValues(result.entry));
      setDay(result);
    }).catch((error: unknown) => {
      if (!request.signal.aborted) setDayError(error);
    });
    return () => request.abort();
  }, [entryDate, dayRequest, reset]);

  useEffect(() => {
    const request = new AbortController();
    void api<ReflectionMonthDto>(`${reflectionsPath}?month=${encodeURIComponent(month)}`, { signal: request.signal }).then(result => {
      if (!request.signal.aborted) setMonthDays(result);
    }).catch((error: unknown) => {
      if (!request.signal.aborted) setMonthError(error);
    });
    return () => request.abort();
  }, [month, monthRequest]);

  function openMonth(nextMonth: string) {
    if (!reflectionMonthSchema.safeParse(nextMonth).success || nextMonth > today.slice(0, 7) || nextMonth === month) return;
    setMonthDays(undefined);
    setMonthError(undefined);
    setMonth(nextMonth);
  }

  function openDay(date: string) {
    setPendingDate(undefined);
    setDateError('');
    openMonth(date.slice(0, 7));
    if (date === entryDate) return;
    setDay(undefined);
    setDayError(undefined);
    setSaveError(undefined);
    setConflict(undefined);
    setSaved(false);
    setEntryDate(date);
  }

  function selectDay(date: string) {
    if (!calendarDateSchema.safeParse(date).success || date > today) {
      setDateError('Chọn ngày hợp lệ, từ hôm nay trở về trước.');
      return;
    }
    setDateError('');
    if (date !== entryDate && isDirty) setPendingDate(date);
    else openDay(date);
  }

  function refreshMonth() {
    setMonthError(undefined);
    setMonthRequest(request => request + 1);
  }

  async function reviewSavedVersion() {
    setReviewing(true);
    setSaveError(undefined);
    try {
      setConflict(await api<ReflectionDay>(`${reflectionsPath}/${entryDate}`));
    } catch (error) {
      setSaveError(error);
    } finally {
      setReviewing(false);
    }
  }

  const submit = handleSubmit(async input => {
    if (!canWrite || !day || pendingDate || reviewing || conflict === null) return;
    setSaved(false);
    setSaveError(undefined);
    setDateError('');
    try {
      const entry = await api<DailyReflection>(`${reflectionsPath}/${entryDate}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...input, revision: conflict ? conflict.entry?.revision ?? 0 : input.revision,
          gratitudeText: input.gratitudeText || null, reflectionText: input.reflectionText || null,
        }),
      });
      reset(formValues(entry));
      setDay({ entryDate, entry });
      setConflict(undefined);
      setSaved(true);
      if (month === entryDate.slice(0, 7)) refreshMonth();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setConflict(null);
          return;
        }
        if (error.field === 'entryDate') {
          setDateError(error.message);
          return;
        }
        const field = error.field === 'rating' ? error.field : textFields.find(({ name }) => name === error.field)?.name;
        if (field) {
          setError(field, { message: error.message });
          return;
        }
      }
      setSaveError(error);
    }
  });

  const busy = isSubmitting || reviewing;
  return (
    <section className="workspace-page">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3"
        role="group" aria-label="Chọn ngày nhật ký">
        <label htmlFor="reflection-date" className="text-sm font-semibold">Ngày nhật ký</label>
        <input id="reflection-date" type="date" value={pendingDate ?? entryDate} min="0001-01-01" max={today}
          disabled={busy} onChange={event => selectDay(event.target.value)} className="form-input w-auto max-w-full"
          aria-invalid={!!dateError} aria-describedby={dateError ? 'reflection-date-error' : undefined} />
        <Button type="button" variant="outline" className="min-h-9 px-3" disabled={busy}
          onClick={() => selectDay(today)}>Hôm nay</Button>
        <Button type="button" variant="outline" className="min-h-9 px-3" disabled={busy}
          onClick={() => setShowHistory(true)}>Lịch sử theo tháng</Button>
        {dateError && <p id="reflection-date-error" role="alert" className="w-full text-sm text-red-700">{dateError}</p>}
      </div>
      {showHistory && <WorkspaceDialog title="Lịch sử nhật ký" onClose={() => setShowHistory(false)}>
        <div>
          <label htmlFor="reflection-month" className="mb-2 block text-sm font-semibold">Ngày đã ghi trong tháng</label>
          <input id="reflection-month" type="month" value={month} min="0001-01" max={today.slice(0, 7)}
            disabled={busy} onChange={event => openMonth(event.target.value)} className="form-input" />
          {monthError ? (
            <div className="mt-3 space-y-2"><ErrorNotice error={monthError} />
              <Button type="button" variant="outline" className="min-h-9 px-3" onClick={refreshMonth}>Thử lại</Button>
            </div>
          ) : monthDays?.entryDates.length ? (
            <ul className="mt-4 grid max-h-[65vh] gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
              {monthDays.entryDates.map(date => (
                <li key={date}>
                  <Button type="button" variant="outline"
                    className="min-h-10 w-full justify-start px-3.5 aria-[current=date]:border-teal-600 aria-[current=date]:bg-teal-50 aria-[current=date]:text-teal-950 aria-[current=date]:ring-1 aria-[current=date]:ring-teal-200"
                    aria-current={date === entryDate ? 'date' : undefined}
                    disabled={busy || date > today} onClick={() => {
                      setShowHistory(false);
                      selectDay(date);
                    }}>{dayLabel(date)}</Button>
                </li>
              ))}
            </ul>
          ) : <p role="status" className="mt-3 text-sm text-slate-600">{monthDays ? 'Tháng này chưa có nhật ký.' : 'Đang tải danh sách ngày…'}</p>}
        </div>
      </WorkspaceDialog>}

      <div className="workspace-panel space-y-4 rounded-xl border border-slate-200 bg-white px-4 pt-4"
        role="region" aria-label="Nội dung nhật ký" tabIndex={0}>
        <h2 className="text-xl font-semibold">{dayLabel(entryDate)}</h2>
        {pendingDate && (
          <section role="alert" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
            <p className="text-sm">Ngày đang mở có thay đổi chưa lưu. Bạn có muốn bỏ bản nháp để mở ngày {dayLabel(pendingDate)}?</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="min-h-9 px-3" onClick={() => setPendingDate(undefined)}>Quay lại sửa</Button>
              <Button type="button" className="min-h-9 px-3" onClick={() => openDay(pendingDate)}>Bỏ bản nháp</Button>
            </div>
          </section>
        )}
        {dayError ? (
          <div className="space-y-3"><ErrorNotice error={dayError} />
            <Button type="button" variant="outline" onClick={() => {
              setDayError(undefined);
              setDayRequest(request => request + 1);
            }}>Thử lại</Button>
          </div>
        ) : day ? (
          <form noValidate onSubmit={submit} className="space-y-4">
            {!day.entry && <p className="text-sm text-slate-600">Ngày này chưa có nhật ký.</p>}
            <fieldset disabled={busy || !!pendingDate} className="space-y-5">
              {textFields.map(({ name, label }) => (
                <div key={name}>
                  <label htmlFor={`reflection-${name}`} className="mb-2 block text-sm font-semibold">{label}</label>
                  <textarea id={`reflection-${name}`} className="form-input resize-y" rows={4} readOnly={!canWrite}
                    aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `reflection-${name}-error` : undefined}
                    {...register(name)} />
                  {errors[name] && <p id={`reflection-${name}-error`} className="mt-1 text-sm text-red-700">{errors[name]?.message}</p>}
                </div>
              ))}
              <div>
                <label htmlFor="reflection-rating" className="mb-2 block text-sm font-semibold">Điểm tự đánh giá (tùy chọn)</label>
                <select id="reflection-rating" className="form-input max-w-xs" disabled={!canWrite}
                  aria-invalid={!!errors.rating} aria-describedby={errors.rating ? 'reflection-rating-error' : undefined}
                  {...register('rating', { setValueAs: value => value === '' || value == null ? null : Number(value) })}>
                  <option value="">Không chấm điểm</option>
                  {reflectionRatings.map(rating => <option key={rating} value={rating}>{rating} · {reflectionRatingLabels[rating]}</option>)}
                </select>
                {errors.rating && <p id="reflection-rating-error" className="mt-1 text-sm text-red-700">{errors.rating.message}</p>}
              </div>
            </fieldset>

            {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
            {errors.revision && <p role="alert" className="text-sm text-red-700">{errors.revision.message}</p>}
            {saveError !== undefined && <ErrorNotice error={saveError} />}
            {conflict !== undefined && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
                <p role="alert" className="text-sm">Nhật ký đã thay đổi ở nơi khác. Bản nháp của bạn vẫn còn trong biểu mẫu.</p>
                {conflict ? (
                  <>
                    <SavedVersion entry={conflict.entry} />
                    <p className="text-sm">Chọn Lưu bản nháp để cập nhật nhật ký bằng nội dung trong biểu mẫu.</p>
                  </>
                ) : (
                  <Button type="button" variant="outline" disabled={busy || !!pendingDate} onClick={reviewSavedVersion}>
                    {reviewing ? 'Đang tải…' : 'Xem bản đã lưu'}
                  </Button>
                )}
              </div>
            )}
            {canWrite && (
              <div className="workspace-form-actions">
                <Button type="submit" disabled={busy || !!pendingDate || conflict === null}>
                  {isSubmitting ? 'Đang lưu…' : conflict ? 'Lưu bản nháp' : 'Lưu'}
                </Button>
                {saved && !isDirty && <p role="status" className="text-sm text-teal-800">Đã lưu nhật ký.</p>}
              </div>
            )}
          </form>
        ) : <p role="status" className="text-sm text-slate-600">Đang tải nhật ký…</p>}
      </div>
    </section>
  );
}
