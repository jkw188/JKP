'use client';

import {
  addCalendarDays, calendarDateFormatter, calendarWeekStart, timetableDateSchema, timetableLastDate,
  timetableWeekStartSchema, type TimetableItemDto, type TimetableWeekDto,
} from '@jkp/contracts';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { blockingWeekdayLabels, formatBlockingTime } from '@/lib/blocking';
import { TimetableEditor } from './timetable-editor';

type Selection = { start?: string; movedFrom?: string };
type WeekResult = { selection: Selection } & ({ week: TimetableWeekDto } | { error: unknown });
type Notice = { message: string; error?: boolean };
type Editor = { date: string; item?: TimetableItemDto };

const shortDate = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC',
});
const primaryCard = 'block w-full space-y-1 rounded-lg border border-teal-100 bg-teal-50 p-2 text-left text-teal-950';
const blockingCard = 'block space-y-1 rounded-lg border border-indigo-100 bg-indigo-50 p-2 text-indigo-950';

function SlotTime({ startMinute, endMinute }: { startMinute: number; endMinute: number }) {
  return (
    <span className="block text-xs font-semibold tabular-nums">
      {formatBlockingTime(startMinute)}–{formatBlockingTime(endMinute)}
    </span>
  );
}

function readWeek(start: string | undefined, signal: AbortSignal) {
  return api<TimetableWeekDto>(start ? `/timetable?weekStart=${start}` : '/timetable', { signal });
}

function adjacentWeek(start: string | undefined, offset: number) {
  if (start) return timetableWeekStartSchema.safeParse(addCalendarDays(start, offset)).data;
}

export function Timetable({ canWrite, canReadBlocking, canWriteBlocking }: {
  canWrite: boolean;
  canReadBlocking: boolean;
  canWriteBlocking: boolean;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<Selection>({});
  const [result, setResult] = useState<WeekResult>();
  const [editor, setEditor] = useState<Editor>();
  const [showBlocking, setShowBlocking] = useState(false);
  const [dateError, setDateError] = useState('');
  const [notice, setNotice] = useState<Notice>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      try {
        const [week] = await Promise.all([
          readWeek(selection.start, signal),
          selection.movedFrom ? readWeek(selection.movedFrom, signal) : undefined,
        ]);
        if (!signal.aborted) setResult({ selection, week });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        if (error instanceof ApiError && error.status === 403) router.replace('/access-denied');
        setResult({ selection, error });
      }
    };
    void load();
    return () => controller.abort();
  }, [selection, router]);

  const rendered = result?.selection === selection ? result : undefined;
  const week = rendered && 'week' in rendered ? rendered.week : undefined;
  const weekStart = week?.weekStart ?? selection.start;
  const previous = adjacentWeek(weekStart, -7);
  const next = adjacentWeek(weekStart, 7);
  const today = week ? calendarDateFormatter(week.timeZone)(new Date()) : undefined;

  function chooseWeek(start?: string) {
    setSelection({ start });
    setNotice(undefined);
    setDateError('');
  }

  function finishEditing(message: string, date?: string, error = false) {
    const start = date ? calendarWeekStart(date) : weekStart;
    const movedFrom = editor?.item && start !== weekStart ? weekStart : undefined;
    setSelection({ start, movedFrom });
    setDateError('');
    setEditor(undefined);
    setNotice({ message, error });
  }

  return (
    <section className="timetable-page space-y-5" aria-labelledby="timetable-title">
      <h1 id="timetable-title" className="text-3xl font-bold tracking-tight">Thời khóa biểu</h1>
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div className="space-y-2">
          {week && (
            <h2 className="font-semibold tabular-nums" aria-live="polite">
              <time dateTime={week.weekStart}>{fullDate.format(new Date(week.weekStart))}</time>
              {' – '}
              <time dateTime={week.weekEnd}>{fullDate.format(new Date(week.weekEnd))}</time>
            </h2>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Điều hướng tuần">
            <Button type="button" variant="outline" disabled={!previous} onClick={() => chooseWeek(previous)}>
              <ChevronLeft size={16} aria-hidden="true" /> Tuần trước
            </Button>
            <Button type="button" variant="outline" disabled={!next} onClick={() => chooseWeek(next)}>
              Tuần sau <ChevronRight size={16} aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" onClick={() => chooseWeek()}>Tuần này</Button>
          </div>
        </div>
        <form className="flex flex-wrap items-end gap-2" key={weekStart} noValidate onSubmit={event => {
          event.preventDefault();
          const input = new FormData(event.currentTarget).get('date');
          const date = timetableDateSchema.safeParse(input);
          if (date.success) chooseWeek(calendarWeekStart(date.data));
          else setDateError('Chọn ngày hợp lệ để mở tuần.');
        }}>
          <label className="block text-sm font-semibold">
            <span className="mb-1 block">Chọn ngày</span>
            <input type="date" name="date" className="form-input min-h-11" defaultValue={weekStart}
              min="0001-01-01" max={timetableLastDate} aria-invalid={!!dateError}
              aria-describedby={dateError ? 'timetable-date-error' : undefined} />
          </label>
          <Button type="submit" variant="outline">Đến tuần</Button>
          {dateError && <p id="timetable-date-error" role="alert" className="w-full text-sm text-red-700">{dateError}</p>}
        </form>
        {canReadBlocking && (
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="size-4 accent-indigo-700" checked={showBlocking}
              onChange={event => setShowBlocking(event.currentTarget.checked)} />
            Hiện Blocking
          </label>
        )}
      </div>

      {notice && <p role={notice.error ? 'alert' : 'status'} className={notice.error ? 'text-sm text-red-700' : 'text-sm text-teal-800'}>
        {notice.message}
      </p>}
      {!rendered && <p role="status" className="text-sm text-slate-600">Đang tải lịch tuần…</p>}
      {rendered && 'error' in rendered && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{apiMessage(rendered.error)}</p>
          <Button type="button" variant="outline" onClick={() => setSelection({ ...selection })}>Thử lại</Button>
        </div>
      )}
      {week && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white focus-visible:outline-teal-700"
          tabIndex={0} role="region" aria-label="Lịch tuần từ thứ Hai đến Chủ nhật">
          <div className="grid min-w-[52.5rem] grid-cols-7 divide-x divide-slate-200">
            {week.blockingByDay.map(({ date, weekday, slots }) => {
              const items = week.items.filter(item => item.date === date);
              return (
                <section key={date} aria-label={`${blockingWeekdayLabels[weekday]} ${fullDate.format(new Date(date))}`}
                  className="min-w-0">
                  <h3 className={`border-b border-slate-200 px-2 py-3 text-center text-sm font-semibold ${
                    date === today ? 'bg-teal-800 text-white' : 'bg-slate-50 text-slate-800'
                  }`}>
                    {blockingWeekdayLabels[weekday]}
                    <time dateTime={date} aria-current={date === today ? 'date' : undefined}
                      className="mt-0.5 block font-normal tabular-nums">{shortDate.format(new Date(date))}</time>
                  </h3>
                  <div className="min-h-40 space-y-3 p-2">
                    {canWrite && (
                      <Button type="button" variant="outline" className="w-full gap-1 px-1"
                        aria-label={`Thêm lịch ${fullDate.format(new Date(date))}`}
                        onClick={() => setEditor({ date })}>
                        <Plus size={14} aria-hidden="true" /> Thêm
                      </Button>
                    )}
                    {!items.length && <p className="px-1 text-xs text-slate-600">Chưa có lịch</p>}
                    <ul className="space-y-2">
                      {items.map(item => {
                        const content = (
                          <>
                            <SlotTime {...item} />
                            <span className="block text-xs font-semibold wrap-anywhere">{item.title}</span>
                            {item.location && <span className="block text-xs wrap-anywhere">{item.location}</span>}
                            {item.note && <span className="block whitespace-pre-wrap text-xs wrap-anywhere">{item.note}</span>}
                          </>
                        );
                        return (
                          <li key={item.id}>
                            {canWrite
                              ? <button type="button" title="Sửa mục lịch" className={`${primaryCard} hover:border-teal-600`}
                                onClick={() => setEditor({ date, item })}>{content}</button>
                              : <div className={primaryCard}>{content}</div>}
                          </li>
                        );
                      })}
                    </ul>
                    {showBlocking && slots.length > 0 && (
                      <ul className="space-y-2" aria-label="Blocking">
                        {slots.map(slot => {
                          const content = (
                            <>
                              <span className="block text-xs font-semibold text-indigo-800">Blocking</span>
                              <SlotTime {...slot} />
                              <span className="block text-xs font-semibold wrap-anywhere">{slot.label}</span>
                              {slot.note && <span className="block whitespace-pre-wrap text-xs wrap-anywhere">{slot.note}</span>}
                            </>
                          );
                          return (
                            <li key={slot.startMinute}>
                              {canWriteBlocking
                                ? <Link href={`/blocking?weekday=${weekday}&slot=${slot.startMinute}`}
                                  title="Chỉnh sửa trong Thiết lập Blocking" className={`${blockingCard} hover:border-indigo-600`}>
                                  {content}
                                </Link>
                                : <div className={blockingCard}>{content}</div>}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
      {editor && (
        <TimetableEditor date={editor.date} item={editor.item} onClose={() => setEditor(undefined)}
          onSave={item => finishEditing(editor.item ? 'Đã cập nhật mục lịch.' : 'Đã thêm mục lịch.', item.date)}
          onDelete={() => finishEditing('Đã xóa mục lịch.')}
          onReload={(message, date) => finishEditing(message, date, true)} />
      )}
    </section>
  );
}
