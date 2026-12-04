'use client';

import { calendarDateSchema, type DashboardBlockingDto } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BlockingSlotList } from '@/components/blocking-slot-list';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { blockingWeekdayLabels } from '@/lib/blocking';

type Selection = { date: string | null };
type LoadResult = { selection: Selection } & ({ data: DashboardBlockingDto } | { error: unknown });

const dateErrorMessage = 'Chọn ngày hợp lệ theo định dạng YYYY-MM-DD.';
const todayRefreshInterval = 30_000;

function adjacentDate(date: string, offset: number): string | null {
  if (!date) return null;
  const adjacent = new Date(date);
  adjacent.setUTCDate(adjacent.getUTCDate() + offset);
  return calendarDateSchema.safeParse(adjacent.toISOString().split('T')[0]).data ?? null;
}

export function DashboardBlocking({ accountId }: { accountId: string }) {
  const router = useRouter();
  const storageKey = `jkp:dashboard:blocking-date:${accountId}`;
  const [selection, setSelection] = useState<Selection>();
  const [result, setResult] = useState<LoadResult>();
  const [invalidDate, setInvalidDate] = useState(false);

  useEffect(() => {
    let storedDate: string | null = null;
    try {
      storedDate = sessionStorage.getItem(storageKey);
    } catch {
      // Use Today if the browser disables session storage.
    }
    setSelection({ date: calendarDateSchema.safeParse(storedDate).data ?? null });
  }, [storageKey]);

  useEffect(() => {
    const currentSelection = selection;
    if (!currentSelection) return;
    const controller = new AbortController();
    const { signal } = controller;
    const query = currentSelection.date ? `?date=${currentSelection.date}` : '';
    let inFlight = false;

    const load = async () => {
      if (inFlight || signal.aborted) return;
      inFlight = true;
      try {
        const data = await api<DashboardBlockingDto>(`/dashboard/blocking${query}`, { signal });
        if (!signal.aborted) setResult({ selection: currentSelection, data });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        setResult({ selection: currentSelection, error });
      } finally {
        inFlight = false;
      }
    };

    function refreshVisibleDay() {
      if (document.visibilityState === 'visible') void load();
    }

    function refreshRestoredPage(event: PageTransitionEvent) {
      if (event.persisted) refreshVisibleDay();
    }

    void load();
    document.addEventListener('visibilitychange', refreshVisibleDay);
    window.addEventListener('pageshow', refreshRestoredPage);
    const interval = currentSelection.date === null ? window.setInterval(refreshVisibleDay, todayRefreshInterval) : undefined;
    return () => {
      controller.abort();
      document.removeEventListener('visibilitychange', refreshVisibleDay);
      window.removeEventListener('pageshow', refreshRestoredPage);
      window.clearInterval(interval);
    };
  }, [selection, router]);

  function selectDate(date: string | null) {
    setInvalidDate(false);
    setSelection({ date });
    try {
      if (date === null) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, date);
    } catch {
      // The date still works for the current visit.
    }
  }

  const activeResult = result?.selection === selection ? result : undefined;
  const data = activeResult && 'data' in activeResult ? activeResult.data : undefined;
  const error = activeResult && 'error' in activeResult ? activeResult.error : undefined;
  const invalidResponse = error instanceof ApiError && error.status === 400;
  const dateMessage = invalidDate ? dateErrorMessage : invalidResponse ? apiMessage(error) : '';
  const date = selection?.date ?? data?.date ?? '';
  const previous = adjacentDate(date, -1);
  const next = adjacentDate(date, 1);

  return (
    <section aria-labelledby="dashboard-blocking-title" className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="dashboard-blocking-title" className="text-lg font-semibold">Blocking</h2>
        <Link href="/blocking" className="text-sm font-semibold text-teal-800 underline">Thiết lập Blocking</Link>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="dashboard-blocking-date" className="mb-1 block text-sm font-medium">Ngày xem</label>
          <input id="dashboard-blocking-date" type="date" value={date} min="0001-01-01" max="9999-12-31"
            aria-invalid={Boolean(dateMessage)} aria-describedby={dateMessage ? 'dashboard-blocking-date-error' : undefined}
            disabled={!selection} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
            onChange={event => {
              const parsed = calendarDateSchema.safeParse(event.currentTarget.value);
              if (parsed.success) selectDate(parsed.data);
              else setInvalidDate(true);
            }} />
        </div>
        <Button type="button" variant="outline" disabled={!previous} onClick={() => previous && selectDate(previous)}>Ngày trước</Button>
        <Button type="button" variant="outline" disabled={!next} onClick={() => next && selectDate(next)}>Ngày sau</Button>
        <Button type="button" variant="outline" disabled={!selection} aria-pressed={selection?.date === null}
          onClick={() => selectDate(null)}>Hôm nay</Button>
      </div>
      {dateMessage && <p id="dashboard-blocking-date-error" role="alert" className="text-sm text-red-700">{dateMessage}</p>}

      {!activeResult && <p role="status" className="text-sm text-slate-600">Đang tải khối giờ…</p>}
      {activeResult && 'error' in activeResult && !invalidResponse && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">{apiMessage(error)}</p>
          {!(error instanceof ApiError && (error.status === 401 || error.status === 403)) && (
            <Button type="button" variant="outline" onClick={() => setSelection({ date: selection?.date ?? null })}>Thử lại</Button>
          )}
        </div>
      )}
      {data && (
        <div className="space-y-3 border-t border-slate-100 pt-4" aria-live="polite">
          <h3 className="text-sm font-semibold">{blockingWeekdayLabels[data.weekday]} · <time dateTime={data.date}>{data.date.split('-').reverse().join('/')}</time></h3>
          <BlockingSlotList slots={data.slots} />
        </div>
      )}
    </section>
  );
}
