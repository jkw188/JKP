'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { CompletionCheckbox, useDashboardRevision } from './completion-checkbox';
import { Glyph } from '@/components/ui/glyph';
import {
  calendarDateFormatter,
  formatCalendarDateVn,
  type PlanTrackingMatrixDto,
  type TrackingMatrixRowDto,
} from '@jkp/contracts';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

type DailyActionsOverview = {
  today: string;
  periodId?: string;
  canFinish: boolean;
  hasTodayPeriod: boolean;
  totalActions: number;
  unmarked: TrackingMatrixRowDto[];
};

type LoadResult = { data: DailyActionsOverview } | { error: unknown };

export function DashboardDailyActions({ canWrite, timeZone }: { canWrite: boolean; timeZone: string }) {
  const revision = useDashboardRevision('action');
  const router = useRouter();
  const [result, setResult] = useState<LoadResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const today = calendarDateFormatter(timeZone)(new Date());
        const matrix = await api<PlanTrackingMatrixDto>(
          `/plan-tracking/matrix?type=DAY&from=${today}&to=${today}`,
          { signal },
        );
        if (signal.aborted) return;

        const todayPeriod = matrix.periods[0];
        const allActions = matrix.items.filter(item => item.kind === 'ACTION');
        const markedIds = new Set(
          todayPeriod
            ? matrix.statuses
              .filter(entry => entry.periodId === todayPeriod.id)
              .map(entry => entry.itemId)
            : [],
        );
        const unmarked = todayPeriod
          ? allActions.filter(item => !markedIds.has(item.itemId))
          : [];

        setResult({
          data: {
            today,
            periodId: todayPeriod?.id,
            canFinish: matrix.statusDefinitions.some(status => status.code === 'FINISHED'),
            hasTodayPeriod: Boolean(todayPeriod),
            totalActions: allActions.length,
            unmarked,
          },
        });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        setResult({ error });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, router, revision, timeZone]);

  const doneCount =
    result && 'data' in result ? Math.max(0, result.data.totalActions - result.data.unmarked.length) : 0;
  const totalCount = result && 'data' in result ? result.data.totalActions : 0;
  const progressPct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  const page = useTablePage(result && 'data' in result ? result.data.unmarked : [], { size: 3, label: 'action' });

  return (
    <section aria-labelledby="dashboard-daily-actions-title" className="flex h-full min-h-0 flex-col rounded-[4px] border border-[#94aed7]/13 bg-[#323954]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3.5 pb-2 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="dashboard-daily-actions-title" className="section-title-accent">
            Hành động hôm nay
          </h2>
          {result && 'data' in result && result.data.hasTodayPeriod && (
            <span className="rounded-[3px] bg-[#64c5eb]/14 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#a6e3f7]">
              {doneCount}/{totalCount}
            </span>
          )}
        </div>
        <Link
          href="/plan-tracking/daily"
          title="Mở Daily Tracking"
          aria-label="Mở Daily Tracking"
          className="icon-action-btn"
        >
          <Glyph name="arrow" />
        </Link>
      </div>
      {result && 'data' in result && result.data.hasTodayPeriod && (
        <div className="px-3.5 pb-1">
          <div className="prog-track h-[3px]!">
            <div className="prog-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 p-3" aria-live="polite">
        {!result && <p className="text-xs text-slate-600">Đang tải danh sách Action hôm nay…</p>}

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
          !result.data.hasTodayPeriod ? (
            <p className="text-xs text-slate-600">
              Ngày {formatCalendarDateVn(result.data.today)} chưa nằm trong lịch kế hoạch Daily.{' '}
              <Link href="/plan-tracking/daily" className="font-semibold text-teal-800 hover:underline">
                Mở trang Daily
              </Link>
            </p>
          ) : result.data.totalActions === 0 ? (
            <p className="text-xs text-slate-600">
              Chưa có Action nào trong Action Plan.{' '}
              <Link href="/action-plan" className="font-semibold text-teal-800 hover:underline">
                Thiết lập Action Plan
              </Link>
            </p>
          ) : result.data.unmarked.length === 0 ? (
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>Tất cả {result.data.totalActions} Action hôm nay ({formatCalendarDateVn(result.data.today)}) đã được đánh dấu.</span>
            </div>
          ) : (
            <ul className="day-list min-h-full">
              {page.rows.map(action => (
                <li key={action.itemId} className="row-item">
                  {result.data.periodId && (
                    <CompletionCheckbox label={action.name} disabled={!canWrite || !result.data.canFinish}
                      target={{ kind: 'action', id: action.itemId, periodId: result.data.periodId }} />
                  )}
                  <div className="min-w-0 flex-1 leading-tight">
                    <strong className="block truncate" title={action.name}>{action.name}</strong>
                    <span className="block truncate text-[11.5px] text-[#a2b0cc]" title={action.targetText ?? undefined}>
                      {action.targetText}
                    </span>
                  </div>
                  <div className="flex max-w-[40%] flex-wrap justify-end gap-1">
                    {action.blocks.map(block => (
                      <span key={block.id} title={block.name} className="badge badge-mono">{block.code}</span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
      {result && 'data' in result && page.footer}
    </section>
  );
}
