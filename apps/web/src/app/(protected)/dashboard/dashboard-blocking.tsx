'use client';

import type { DashboardCurrentBlockingDto } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BlockingSlotList } from '@/components/blocking-slot-list';
import { Button } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { api, ApiError, apiMessage } from '@/lib/api';
import { TodayBlockingPanel } from './today-blocking';

type LoadResult = { data: DashboardCurrentBlockingDto } | { error: unknown };

const refreshInterval = 30_000;

export function DashboardBlocking({ canWrite }: { canWrite: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<LoadResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let inFlight = false;

    async function load() {
      if (inFlight || signal.aborted) return;
      inFlight = true;
      try {
        const data = await api<DashboardCurrentBlockingDto>('/dashboard/blocking/current', { signal });
        if (!signal.aborted) setResult({ data });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        setResult({ error });
      } finally {
        inFlight = false;
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === 'visible') void load();
    }

    function refreshRestoredPage(event: PageTransitionEvent) {
      if (event.persisted) refreshWhenVisible();
    }

    void load();
    const interval = window.setInterval(refreshWhenVisible, refreshInterval);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('pageshow', refreshRestoredPage);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('pageshow', refreshRestoredPage);
    };
  }, [attempt, router]);

  const current = (
    <div aria-live="polite">
      {!result && <p className="text-sm text-slate-600">Đang tải block…</p>}
      {result && 'error' in result && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-700">{apiMessage(result.error)}</p>
          {!(result.error instanceof ApiError && (result.error.status === 401 || result.error.status === 403)) && (
            <Button type="button" variant="outline" onClick={() => {
              setResult(undefined);
              setAttempt(previous => previous + 1);
            }}>Thử lại</Button>
          )}
        </div>
      )}
      {result && 'data' in result && <>
        {result.data.slot
          ? <BlockingSlotList slots={[result.data.slot]} />
          : <p className="text-sm text-slate-600">Không có block hiện tại</p>}
        {result.data.upcoming.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3 opacity-50" aria-label="Các block tiếp theo">
            <BlockingSlotList slots={result.data.upcoming} />
          </div>
        )}
      </>}
    </div>
  );

  return (
    <section aria-labelledby="dashboard-blocking-title" className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
        <h2 id="dashboard-blocking-title" className="text-lg font-semibold">Blocking hôm nay</h2>
        <Link href="/blocking" className="text-sm font-semibold text-teal-800 underline">Thiết lập Blocking</Link>
      </div>
      <div className="p-4">
        <WorkspaceTabs label="Block hôm nay" tabs={[
          { id: 'current', label: 'Hiện tại', content: current },
          { id: 'full-day', label: 'Cả ngày', content: (
            <TodayBlockingPanel canWrite={canWrite} onChanged={() => setAttempt(previous => previous + 1)} />
          ) },
        ]} />
      </div>
    </section>
  );
}