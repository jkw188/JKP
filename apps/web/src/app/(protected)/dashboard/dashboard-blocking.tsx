'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { Glyph } from '@/components/ui/glyph';
import type { BlockingSlot, DashboardCurrentBlockingDto } from '@jkp/contracts';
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
      className={`row-item ${
        active ? 'active-slot' : ''
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-bold text-[#f1f5fb]">
          <span className="font-mono text-xs">
            {formatBlockingTime(slot.startMinute)}–{formatBlockingTime(slot.endMinute)}
          </span>{' '}
          · {slot.label}
        </p>
        {slot.note && <p className="truncate text-[11px] text-[#a2b0cc]">{slot.note}</p>}
      </div>
      <span
        className={`badge ${
          active ? 'badge-ok' : 'bg-white/6 text-[#a2b0cc]'
        }`}
      >
        {active ? 'Đang chạy' : 'Sắp tới'}
      </span>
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

  const page = useTablePage(result && 'data' in result ? result.data.upcoming : [], { size: 2, label: 'khung giờ sắp tới' });

  return (
    <>
      <section aria-labelledby="dashboard-blocking-title" className="flex h-full min-h-0 flex-col rounded-[4px] border border-[#94aed7]/13 bg-[#323954]">
        <div className="flex shrink-0 items-center justify-between gap-2 px-3.5 pb-2 pt-3">
          <h2 id="dashboard-blocking-title" className="section-title-accent">Blocking hôm nay</h2>
          <button
            type="button"
            onClick={() => setDetailOpen(true)}
            title="Chi tiết Blocking hôm nay"
            aria-label="Chi tiết Blocking hôm nay"
            className="icon-action-btn"
          >
            <Glyph name="arrow" />
          </button>
        </div>

        <div className="min-h-0 flex-1 p-3" aria-live="polite">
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
            <ul className="day-list min-h-full">
              {result.data.slot ? (
                <CompactSlotRow slot={result.data.slot} active />
              ) : (
                <li className="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 text-xs text-slate-500">
                  Không có block hiện tại
                </li>
              )}
              {page.rows.map(slot => (
                <CompactSlotRow key={slot.startMinute} slot={slot} />
              ))}
            </ul>
          )}
        </div>
        {result && 'data' in result && page.footer}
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
