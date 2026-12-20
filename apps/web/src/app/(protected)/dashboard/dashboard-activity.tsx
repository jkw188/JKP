'use client';

import { useDashboardRevision } from './completion-checkbox';
import { Glyph } from '@/components/ui/glyph';
import {
  calendarDateFormatter,
  type PlanTrackingMatrixDto,
} from '@jkp/contracts';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';

type DayBucket = {
  date: string;
  label: string;
  done: number;
  total: number;
  level: 0 | 1 | 2 | 3 | 4;
};

const WEEKS = 36;
const DAYS = WEEKS * 7;

function firstMonday(today: string) {
  const weekday = new Date(today).getUTCDay() || 7;
  return shiftDate(today, 1 - weekday - (WEEKS - 1) * 7);
}

function shiftDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatShortVn(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function DashboardActivity({ canViewAnalytics, timeZone }: { canViewAnalytics: boolean; timeZone: string }) {
  const revision = useDashboardRevision('action');
  const [buckets, setBuckets] = useState<DayBucket[]>([]);
  const [hovered, setHovered] = useState<DayBucket | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const today = calendarDateFormatter(timeZone)(new Date());
        const from = firstMonday(today);
        const matrix = await api<PlanTrackingMatrixDto>(
          `/plan-tracking/matrix?type=DAY&from=${from}&to=${today}`,
          { signal },
        );
        if (signal.aborted) return;

        const actions = new Set(matrix.items.filter(item => item.kind === 'ACTION').map(item => item.itemId));
        const actionCount = actions.size;
        const periodByDate = new Map<string, string>();
        for (const period of matrix.periods) {
          periodByDate.set(period.startDate, period.id);
        }
        const doneByPeriod = new Map<string, number>();
        for (const status of matrix.statuses) {
          if (!actions.has(status.itemId)) continue;
          doneByPeriod.set(status.periodId, (doneByPeriod.get(status.periodId) ?? 0) + 1);
        }

        const list: DayBucket[] = [];
        for (let i = 0; i < DAYS; i++) {
          const date = shiftDate(from, i);
          const pid = periodByDate.get(date);
          const done = pid ? (doneByPeriod.get(pid) ?? 0) : 0;
          const ratio = actionCount > 0 ? done / actionCount : 0;
          const level: 0 | 1 | 2 | 3 | 4 =
            done === 0 ? 0
            : ratio >= 0.85 ? 4
            : ratio >= 0.6 ? 3
            : ratio >= 0.3 ? 2
            : 1;
          list.push({ date, label: formatShortVn(date), done, total: actionCount, level });
        }
        setBuckets(list);
      } catch {
        if (!signal.aborted) {
          const today = new Date().toISOString().slice(0, 10);
          const from = firstMonday(today);
          setBuckets(
            Array.from({ length: DAYS }, (_, i) => {
              const date = shiftDate(from, i);
              return { date, label: formatShortVn(date), done: 0, total: 0, level: 0 };
            }),
          );
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [revision, timeZone]);

  const totalMarked = useMemo(() => buckets.reduce((sum, b) => sum + b.done, 0), [buckets]);

  const monthLabels = useMemo(() => {
    if (!buckets.length) return [];
    const labels: { col: number; text: string }[] = [];
    let lastMonth = '';
    for (let w = 0; w < WEEKS; w++) {
      const b = buckets[w * 7];
      if (!b) continue;
      const month = `T${Number(b.date.slice(5, 7))}`;
      if (month !== lastMonth) {
        labels.push({ col: w, text: month });
        lastMonth = month;
      }
    }
    return labels;
  }, [buckets]);

  return (
    <article className="card flex h-full min-h-0 flex-col">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="section-title-accent">Activity</h2>
        {canViewAnalytics && (
          <Link
            href="/performance-report"
            className="icon-action-btn"
            title="Báo cáo hiệu suất"
            aria-label="Báo cáo hiệu suất"
          >
            <Glyph name="arrow" />
          </Link>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="heatmap-shell">
          <div />
          <div className="relative h-3.5 text-[10px] font-medium text-[#99a8c6]">
            {monthLabels.map(({ col, text }) => (
              <span
                key={`${col}-${text}`}
                style={{ left: `${(col / WEEKS) * 100}%` }}
                className="absolute top-0"
              >
                {text}
              </span>
            ))}
          </div>

          <div className="flex flex-col justify-between py-0.5 text-[9.5px] font-medium text-[#99a8c6]">
            <span>T2</span>
            <span>T4</span>
            <span>T6</span>
            <span>CN</span>
          </div>

          <div
            className="heatmap-grid"
            style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}
            onMouseLeave={() => setHovered(null)}
          >
            {(loading ? Array.from({ length: DAYS }) : buckets).map((bucket, idx) => {
              const item = bucket as DayBucket | undefined;
              const lvl = item?.level ?? 0;
              return (
                <div
                  key={item?.date ?? idx}
                  className={`hm-cell hm-l${lvl}`}
                  title={item ? `${item.label}: ${item.done}/${item.total} hành động` : undefined}
                  onMouseEnter={() => item && setHovered(item)}
                />
              );
            })}
          </div>
        </div>

        <div className="heatmap-foot">
          <span className="truncate">
            {hovered
              ? `${hovered.label} · ${hovered.done}/${hovered.total} hành động`
              : `${totalMarked} lượt hoàn thành trong ${WEEKS} tuần`}
          </span>
          <div className="hm-legend">
            <span>Ít</span>
            <i className="inline-block size-2.5 rounded-[2px] bg-[#252c45]" />
            <i className="hm-l1 inline-block size-2.5 rounded-[2px]" />
            <i className="hm-l2 inline-block size-2.5 rounded-[2px]" />
            <i className="hm-l3 inline-block size-2.5 rounded-[2px]" />
            <i className="hm-l4 inline-block size-2.5 rounded-[2px]" />
            <span>Nhiều</span>
          </div>
        </div>
      </div>
    </article>
  );
}
