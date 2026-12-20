'use client';

import {
  calendarDateFormatter,
  formatCalendarDateVn,
  type EffectivePreferences,
  type PlanTrackingMatrixDto,
  type TrackingMatrixRowDto,
} from '@jkp/contracts';
import { CalendarCheck, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

type DailyActionsOverview = {
  today: string;
  hasTodayPeriod: boolean;
  totalActions: number;
  unmarked: TrackingMatrixRowDto[];
};

type LoadResult = { data: DailyActionsOverview } | { error: unknown };

export function DashboardDailyActions() {
  const router = useRouter();
  const [result, setResult] = useState<LoadResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const { timeZone } = await api<EffectivePreferences>('/me/preferences', { signal });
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
  }, [attempt, router]);

  return (
    <section aria-labelledby="dashboard-daily-actions-title" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <CalendarCheck size={15} aria-hidden="true" className="text-teal-700" />
          <h2 id="dashboard-daily-actions-title" className="text-sm font-semibold text-slate-900">
            Action chưa đánh dấu hôm nay
          </h2>
          {result && 'data' in result && result.data.hasTodayPeriod && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                result.data.unmarked.length === 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {result.data.unmarked.length === 0
                ? 'Đã đánh dấu đủ'
                : `${result.data.unmarked.length} / ${result.data.totalActions} chưa đánh dấu`}
            </span>
          )}
        </div>
        <ButtonLink
          href="/plan-tracking/daily"
          variant="outline"
          className="min-h-7 px-2.5 py-0.5 text-xs"
        >
          Chi tiết
        </ButtonLink>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3" aria-live="polite">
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
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
              {result.data.unmarked.map(action => (
                <li
                  key={action.itemId}
                  className="flex flex-col justify-between gap-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-2.5 py-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-900" title={action.name}>
                      {action.name}
                    </p>
                    <span className="max-w-28 shrink-0 truncate rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-700" title={action.fieldName}>
                      {action.fieldName}
                    </span>
                  </div>
                  {(action.targetText || action.blocks.length > 0) && (
                    <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-600">
                      <span className="min-w-0 flex-1 truncate" title={action.targetText ?? undefined}>
                        {action.targetText ?? ''}
                      </span>
                      {action.blocks.length > 0 && (
                        <div className="flex shrink-0 gap-1">
                          {action.blocks.map(block => (
                            <span
                              key={block.id}
                              title={block.name}
                              className="rounded border border-teal-200 bg-teal-50 px-1 py-0.5 font-mono text-[10px] font-semibold text-teal-900"
                            >
                              {block.code}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </section>
  );
}
