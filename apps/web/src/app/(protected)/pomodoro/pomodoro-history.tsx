'use client';

import { calendarDateSchema, type PomodoroDay } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';

type DayResult = { selection: string } & ({ day: PomodoroDay } | { error: unknown });
type DayItem = PomodoroDay['items'][number];
const numberFormat = new Intl.NumberFormat('vi-VN');

/** Legacy completed rows have no elapsed value, but always ran their full duration. */
function focusedMilliseconds(item: DayItem) {
  if (item.type !== 'FOCUS') return null;
  return item.elapsedMilliseconds ?? (item.status === 'COMPLETED' ? item.durationSeconds * 1_000 : null);
}

function formatDuration(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  if (minutes > 0) return seconds > 0 ? `${minutes} phút ${seconds} giây` : `${minutes} phút`;
  return `${seconds} giây`;
}

export function PomodoroHistory({ revision }: { revision: number }) {
  const router = useRouter();
  const [selection, setSelection] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<DayResult>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = selection ? `?date=${encodeURIComponent(selection)}` : '';
    void api<PomodoroDay>(`/pomodoro/sessions${query}`, { signal }).then(day => {
      if (!signal.aborted) setResult({ selection, day });
    }).catch(error => {
      if (signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      setResult({ selection, error });
    });
    return () => controller.abort();
  }, [selection, retry, revision, router]);

  const current = result?.selection === selection ? result : undefined;
  const day = current && 'day' in current ? current.day : undefined;
  const formatTime = day ? new Intl.DateTimeFormat('vi-VN', { timeZone: day.timeZone, timeStyle: 'medium' }) : null;
  const totalFocused = day?.items.reduce((sum, item) => sum + (focusedMilliseconds(item) ?? 0), 0) ?? 0;

  return (
    <section aria-labelledby="pomodoro-history-title" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="pomodoro-history-title" className="text-lg font-semibold">Lịch sử theo ngày</h2>
          {day && <p className="mt-1 text-sm text-slate-600">{day.timeZone}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium">
            Ngày xem
            <input type="date" min="0001-01-01" max="9999-12-31" value={selection || day?.date || ''}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 px-3"
              onChange={event => {
                const value = event.currentTarget.value;
                if (!value || calendarDateSchema.safeParse(value).success) setSelection(value);
              }} />
          </label>
          <Button type="button" variant="outline" aria-pressed={!selection} onClick={() => {
            setSelection('');
            setRetry(value => value + 1);
          }}>Hôm nay</Button>
        </div>
      </div>

      {!current && <p role="status" className="text-sm text-slate-600">Đang tải lịch sử…</p>}
      {current && 'error' in current && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{apiMessage(current.error)}</p>
          <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </div>
      )}
      {day && formatTime && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Phiên tập trung hoàn tất</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{numberFormat.format(day.focusCount)}</dd>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Phút tập trung hoàn tất</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{numberFormat.format(day.focusMinutes)}</dd>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Tổng thời gian tập trung (gồm dừng sớm)</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{formatDuration(totalFocused)}</dd>
            </div>
          </dl>
          {day.byCategory.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Tập trung theo nhóm</h3>
              <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                {day.byCategory.map(group => (
                  <li key={group.category ?? 'ungrouped'} className="rounded-lg border border-slate-200 px-3 py-2">
                    {group.category ?? ungroupedLabel} · {numberFormat.format(group.focusCount)} phiên · {numberFormat.format(group.focusMinutes)} phút
                  </li>
                ))}
              </ul>
            </div>
          )}
          {day.items.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có phiên kết thúc trong ngày này.</p>
          ) : (
            <div className="overflow-x-auto">
              <table aria-label="Các phiên đã kết thúc" className="w-full whitespace-nowrap text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-600">
                  <tr>
                    <th scope="col" className="py-2 pr-4 font-medium">Kết thúc</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Loại phiên</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Nhóm</th>
                    <th scope="col" className="py-2 pr-4 font-medium">Thời gian tập trung</th>
                    <th scope="col" className="py-2 font-medium">Kết quả</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {day.items.map(item => {
                    const focused = focusedMilliseconds(item);
                    return (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 tabular-nums"><time dateTime={item.endedAt}>{formatTime.format(new Date(item.endedAt))}</time></td>
                        <td className="py-3 pr-4">{pomodoroTypeLabels[item.type]}</td>
                        <td className="py-3 pr-4">{item.type === 'FOCUS' ? item.category ?? ungroupedLabel : '—'}</td>
                        <td className="py-3 pr-4 tabular-nums">{focused === null ? '—' : formatDuration(focused)}</td>
                        <td className={item.status === 'COMPLETED' ? 'py-3 text-teal-800' : 'py-3 text-amber-700'}>
                          {item.status === 'COMPLETED' ? 'Hoàn tất' : 'Dừng sớm'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
