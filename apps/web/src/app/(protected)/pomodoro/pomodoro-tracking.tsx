'use client';

import { applicationDate, calendarDateSchema, type PomodoroTracking } from '@jkp/contracts';
import { SlidersHorizontal } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTablePage } from '@/components/ui/table-pagination';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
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
  const initialRange = useMemo(() => rangeForPreset('today'), []);
  const [preset, setPreset] = useState<Preset>('today');
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [onlyUsed, setOnlyUsed] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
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
  const totalBlockCreditsMs = data ? data.byBlock.reduce((sum, row) => sum + row.focusedMilliseconds, 0) : 0;

  const page = useTablePage(visibleBlocks, { size: 3, resetKey: queryKey + onlyUsed, label: "block" });

  return (
    <section aria-labelledby="pomodoro-tracking-title" className="card pomo-table-card">
      <div className="section-head">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="pomodoro-tracking-title" className="section-title-accent">Tracking theo Block</h2>
          {data && <p className="pomo-summary">
            Hoàn tất <strong>{numberFormat.format(data.totalFocusCount)}</strong> · Dừng sớm <strong className="text-[#f0b860]">{numberFormat.format(data.totalStoppedCount)}</strong>
            {" · Tổng "}<strong className="text-[#64c5eb]">{formatPomodoroDuration(data.totalFocusedMilliseconds)}</strong>
          </p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="seg-tabs" aria-label="Khoảng thời gian Tracking">
            {presets.filter(item => item.id !== "month").map(item => (
              <button type="button" key={item.id} className={"seg-btn" + (preset === item.id ? " active" : "")}
                aria-pressed={preset === item.id} onClick={() => applyPreset(item.id)}>{item.label}</button>
            ))}
          </div>
          <button type="button" className="btn-slate h-7 px-2" title="Lọc Tracking" aria-label="Lọc Tracking"
            onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={14} aria-hidden="true" /></button>
        </div>
      </div>
      {filtersOpen && (
        <WorkspaceDialog title="Lọc Tracking theo Block" onClose={() => setFiltersOpen(false)} size="md">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs">Từ ngày<input type="date" className="form-input mt-1 block" value={from}
              onChange={event => { setPreset("custom"); setFrom(event.currentTarget.value); }} /></label>
            <label className="text-xs">Đến ngày<input type="date" className="form-input mt-1 block" value={to}
              onChange={event => { setPreset("custom"); setTo(event.currentTarget.value); }} /></label>
            <button type="button" className="btn-slate" onClick={() => applyPreset("month")}>Tháng này</button>
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs">
            <input type="checkbox" className="accent-[#64c5eb]" checked={onlyUsed}
              onChange={event => setOnlyUsed(event.currentTarget.checked)} /> Chỉ hiện Block có phiên
          </label>
          {data && <p className="pomo-summary mt-3">Block đã sử dụng {numberFormat.format(usedBlockCount)}</p>}
        </WorkspaceDialog>
      )}
      <div className="paged-table-box">
        {!validRange && <p role="alert" className="pomo-empty">Khoảng ngày không hợp lệ.</p>}
        {validRange && !current && <p role="status" className="pomo-empty">Đang tải thống kê Tracking…</p>}
        {validRange && current && "error" in current && <div className="pomo-empty flex items-center gap-2">
          <p role="alert">{apiMessage(current.error)}</p>
          <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </div>}
        {validRange && data && <>
            <div className="paged-table-scroll">
              <table aria-label="Thống kê Pomodoro theo Block" className="d-table w-full whitespace-nowrap">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th scope="col" className="px-3 py-2.5">Block</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Hoàn tất</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Dừng sớm</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Tổng</th>
                    <th scope="col" className="px-3 py-2.5 text-right">Thời gian</th>
                    <th scope="col" className="w-36 min-w-28">Tỉ trọng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {page.rows.map(row => {
                    const share = totalBlockCreditsMs > 0 ? (row.focusedMilliseconds / totalBlockCreditsMs) * 100 : 0;
                    return (
                      <tr key={row.block?.id ?? 'unassigned'} className={row.totalSessions === 0 ? 'opacity-60' : undefined}>
                        <td className="px-3 py-2.5">
                          {row.block ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="badge badge-cyan badge-mono">
                                <span title={row.block.name}>{row.block.code}</span>
                              </span>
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
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#202941]">
                              <div
                                className={`h-full rounded-full ${row.block ? 'bg-[#64c5eb]' : 'bg-[#637191]'}`}
                                style={{ width: `${share}%` }}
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
          {!visibleBlocks.length && <p className="pomo-empty">Chưa có dữ liệu Block trong khoảng thời gian đã chọn.</p>}
          {page.footer}
        </>}
      </div>
    </section>
  );
}
