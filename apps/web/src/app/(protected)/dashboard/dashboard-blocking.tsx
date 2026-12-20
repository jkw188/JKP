'use client';

import type { BlockingSlot, DashboardCurrentBlockingDto } from '@jkp/contracts';
import { Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';
import { formatBlockingTime } from '@/lib/blocking';
import { TodayBlockingPanel } from './today-blocking';

function CompactSlotRow({ slot, active }: { slot: BlockingSlot; active?: boolean }) {
  return (
    <li
      className={`flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 ${
        active ? 'border border-teal-200/80 bg-teal-50/60' : 'opacity-70'
      }`}
    >
      <span className="w-24 shrink-0 text-xs font-medium tabular-nums text-slate-600">
        {formatBlockingTime(slot.startMinute)}–{formatBlockingTime(slot.endMinute)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-slate-900">{slot.label}</p>
        {slot.note && <p className="truncate text-[11px] text-slate-600">{slot.note}</p>}
      </div>
    </li>
  );
}

type LoadResult = { data: DashboardCurrentBlockingDto } | { error: unknown };

const refreshInterval = 30_000;

export function DashboardBlocking({ canWrite }: { canWrite: boolean }) {
  const router = useRouter();
  const [result, setResult] = useState<LoadResult>();
  const [attempt, setAttempt] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);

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

  return (
    <>
      <section aria-labelledby="dashboard-blocking-title" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
          <div className="flex items-center gap-2">
            <Clock size={15} aria-hidden="true" className="text-teal-700" />
            <h2 id="dashboard-blocking-title" className="text-sm font-semibold text-slate-900">Blocking hôm nay</h2>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => setDetailOpen(true)}
            className="min-h-7 px-2.5 py-0.5 text-xs"
          >
            Chi tiết
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3" aria-live="polite">
          {!result && <p className="text-xs text-slate-600">Đang tải block…</p>}
          {result && 'error' in result && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-xs text-red-700">{apiMessage(result.error)}</p>
              {!(result.error instanceof ApiError && (result.error.status === 401 || result.error.status === 403)) && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-7 px-2.5 text-xs"
                  onClick={() => {
                    setResult(undefined);
                    setAttempt(previous => previous + 1);
                  }}
                >
                  Thử lại
                </Button>
              )}
            </div>
          )}
          {result && 'data' in result && (
            <ul className="space-y-1.5">
              {result.data.slot ? (
                <CompactSlotRow slot={result.data.slot} active />
              ) : (
                <li className="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 text-xs text-slate-500">
                  Không có block hiện tại
                </li>
              )}
              {result.data.upcoming.map(slot => (
                <CompactSlotRow key={slot.startMinute} slot={slot} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {detailOpen && (
        <WorkspaceDialog title="Chi tiết Blocking hôm nay" size="xl" onClose={() => setDetailOpen(false)}>
          <TodayBlockingPanel
            canWrite={canWrite}
            onChanged={() => setAttempt(previous => previous + 1)}
          />
        </WorkspaceDialog>
      )}
    </>
  );
}
