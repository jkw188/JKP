'use client';

import { applicationDate, calendarDateSchema, type PomodoroTracking } from '@jkp/contracts';
import { BarChart3 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { formatPomodoroDuration, ungroupedLabel } from './pomodoro-labels';

type Preset = 'today' | '7d' | '30d' | 'month' | 'all' | 'custom';
type TrackingResult = { key: string } & ({ data: PomodoroTracking } | { error: unknown });

const numberFormat = new Intl.NumberFormat('vi-VN');
const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

function shiftIsoDate(iso: string, deltaDays: number) {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return date.toISOString().slice(0, 10);
}

function rangeForPreset(preset: Exclude<Preset, 'custom'>): { from: string; to: string } {
  const today = applicationDate();
  if (preset === 'today') return { from: today, to: today };
  if (preset === '7d') return { from: shiftIsoDate(today, -6), to: today };
  if (preset === '30d') return { from: shiftIsoDate(today, -29), to: today };
  if (preset === 'month') return { from: `${today.slice(0, 7)}-01`, to: today };
  return { from: '', to: '' };
}

const presets: Array<{ id: Exclude<Preset, 'custom'>; label: string }> = [
  { id: 'today', label: 'Hôm nay' },
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: 'month', label: 'Tháng này' },
  { id: 'all', label: 'Tất cả' },
];

export function PomodoroTracking({ revision }: { revision: number }) {
  const router = useRouter();
  const initialRange = useMemo(() => rangeForPreset('month'), []);
  const [preset, setPreset] = useState<Preset>('month');
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [onlyUsed, setOnlyUsed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<TrackingResult>();

  const queryKey = `${from}::${to}`;
  const validRange = (!from || calendarDateSchema.safeParse(from).success)
    && (!to || calendarDateSchema.safeParse(to).success)
    && (!from || !to || from <= to);

  useEffect(() => {
    if (!validRange) return;
    const controller = new AbortController();
    const { signal } = controller;
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();

    void api<PomodoroTracking>(`/pomodoro/tracking${qs ? `?${qs}` : ''}`, { signal })
      .then(data => {
        if (!signal.aborted) setResult({ key: queryKey, data });
      })
      .catch(error => {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        setResult({ key: queryKey, error });
      });

    return () => controller.abort();
  }, [from, to, queryKey, validRange, retry, revision, router]);

  function applyPreset(next: Exclude<Preset, 'custom'>) {
    const range = rangeForPreset(next);
    setPreset(next);
    setFrom(range.from);
    setTo(range.to);
  }

  const current = result?.key === queryKey ? result : undefined;
  const data = current && 'data' in current ? current.data : undefined;
  const visibleBlocks = data
    ? (onlyUsed ? data.byBlock.filter(row => row.totalSessions > 0) : data.byBlock)
    : [];
  const usedBlockCount = data ? data.byBlock.filter(row => row.block !== null && row.totalSessions > 0).length : 0;
  const maxBlockMs = visibleBlocks.reduce((max, row) => Math.max(max, row.focusedMilliseconds), 0);
  const totalBlockCreditsMs = data ? data.byBlock.reduce((sum, row) => sum + row.focusedMilliseconds, 0) : 0;

  return (
    <section aria-labelledby="pomodoro-tracking-title" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 size={18} aria-hidden="true" className="text-teal-700" />
            <h2 id="pomodoro-tracking-title" className="text-lg font-semibold">Tracking theo Block</h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Thống kê số phiên và thời gian tập trung theo từng Block. Một phiên gắn nhiều Block sẽ được ghi nhận cho từng Block liên kết.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map(item => (
            <Button
              key={item.id}
              type="button"
              variant={preset === item.id ? 'primary' : 'outline'}
              className="min-h-8 px-2.5 py-1 text-xs"
              onClick={() => applyPreset(item.id)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-3">
        <label className="text-xs font-semibold text-slate-700">
          Từ ngày
          <input
            type="date"
            value={from}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal"
            onChange={event => {
              setPreset('custom');
              setFrom(event.currentTarget.value);
            }}
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Đến ngày
          <input
            type="date"
            value={to}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal"
            onChange={event => {
              setPreset('custom');
              setTo(event.currentTarget.value);
            }}
          />
        </label>
        <label className="ml-auto flex cursor-pointer items-center gap-2 pb-1.5 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-4 accent-teal-700"
            checked={onlyUsed}
            onChange={event => setOnlyUsed(event.currentTarget.checked)}
          />
          Chỉ hiện Block có phiên
        </label>
      </div>

      {!validRange && (
        <p role="alert" className="text-sm text-red-700">Khoảng ngày không hợp lệ (Đến ngày phải từ Từ ngày trở đi).</p>
      )}

      {validRange && !current && <p role="status" className="text-sm text-slate-600">Đang tải thống kê Tracking…</p>}

      {validRange && current && 'error' in current && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{apiMessage(current.error)}</p>
          <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </div>
      )}

      {validRange && data && (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-xs text-slate-700">Phiên hoàn tất</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">
                {numberFormat.format(data.totalFocusCount)}
              </dd>
            </div>
            <div className="rounded-lg bg-amber-50 p-3">
              <dt className="text-xs text-slate-700">Phiên dừng sớm</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-amber-800">
                {numberFormat.format(data.totalStoppedCount)}
              </dd>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-xs text-slate-700">Tổng thời gian tập trung</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-teal-900">
                {formatPomodoroDuration(data.totalFocusedMilliseconds)}
              </dd>
            </div>
            <div className="rounded-lg bg-slate-100 p-3">
              <dt className="text-xs text-slate-700">Block đã sử dụng</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">
                {numberFormat.format(usedBlockCount)}
              </dd>
            </div>
          </dl>

          {visibleBlocks.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có dữ liệu Block nào trong khoảng thời gian đã chọn.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table aria-label="Thống kê Pomodoro theo Block" className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-2.5">Block</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Hoàn tất</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Dừng sớm</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Tổng phiên</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Thời gian tập trung</th>
                    <th scope="col" className="w-48 px-3 py-2.5">Tỉ trọng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleBlocks.map(row => {
                    const share = totalBlockCreditsMs > 0 ? (row.focusedMilliseconds / totalBlockCreditsMs) * 100 : 0;
                    const barWidth = maxBlockMs > 0 ? (row.focusedMilliseconds / maxBlockMs) * 100 : 0;
                    return (
                      <tr key={row.block?.id ?? 'unassigned'} className={row.totalSessions === 0 ? 'opacity-60' : undefined}>
                        <td className="px-3 py-2.5">
                          {row.block ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-teal-900">
                                {row.block.code}
                              </span>
                              <span className="font-medium text-slate-900">{row.block.name}</span>
                            </div>
                          ) : (
                            <span className="italic text-slate-600">{ungroupedLabel}</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-teal-900">
                          {numberFormat.format(row.focusCount)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">
                          {numberFormat.format(row.stoppedCount)}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                          {numberFormat.format(row.totalSessions)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium tabular-nums text-slate-900">
                          {formatPomodoroDuration(row.focusedMilliseconds)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${row.block ? 'bg-teal-600' : 'bg-slate-400'}`}
                                style={{ width: `${Math.max(row.focusedMilliseconds > 0 ? 4 : 0, barWidth)}%` }}
                              />
                            </div>
                            <span className="w-11 text-right text-xs tabular-nums text-slate-600">
                              {percentFormat.format(share)}%
                            </span>
                          </div>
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
