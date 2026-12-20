'use client';

import { useDashboardRevision } from './completion-checkbox';
import { Glyph } from '@/components/ui/glyph';
import {
  calendarDateFormatter,
  type EffectivePreferences,
  type PlanTrackingMatrixDto,
  type PomodoroTracking,
  type TaskAssignmentSummary,
} from '@jkp/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CityParticles } from '@/components/city-particles';
import { api } from '@/lib/api';
import { useOptionalPomodoro } from '../pomodoro/pomodoro-provider';

const dateOptions: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  day: '2-digit',
  month: 'long',
  year: 'numeric',
};

export function DashboardHero({
  displayName,
  preferences,
  canReadPlan,
  canReadPomodoro,
  canReadTasks,
}: {
  displayName: string;
  preferences: EffectivePreferences;
  canReadPlan: boolean;
  canReadPomodoro: boolean;
  canReadTasks: boolean;
}) {
  const taskRevision = useDashboardRevision('task');
  const actionRevision = useDashboardRevision('action');
  const pomodoro = useOptionalPomodoro();
  const { timeZone } = preferences;
  const today = calendarDateFormatter(timeZone)(new Date());
  const [focusMinutes, setFocusMinutes] = useState<number | null>(null);
  const [openTasks, setOpenTasks] = useState<number | null>(null);
  const [dailyProgress, setDailyProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!canReadPomodoro) return;
    const controller = new AbortController();
    const { signal } = controller;
    api<PomodoroTracking>(`/pomodoro/tracking?from=${today}&to=${today}`, { signal })
      .then(data => {
        if (!signal.aborted) setFocusMinutes(Math.floor(data.totalFocusedMilliseconds / 60000));
      })
      .catch(() => { if (!signal.aborted) setFocusMinutes(null); });
    return () => controller.abort();
  }, [canReadPomodoro, pomodoro?.historyRevision, today]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    if (canReadTasks) {
      api<TaskAssignmentSummary>('/task-assignments/summary', { signal })
        .then(summary => { if (!signal.aborted) setOpenTasks(summary.totalOpen); })
        .catch(() => {});
    }

    if (canReadPlan) {
      api<PlanTrackingMatrixDto>(`/plan-tracking/matrix?type=DAY&from=${today}&to=${today}`, { signal })
        .then(matrix => {
          if (signal.aborted) return;
          const actions = new Set(matrix.items.filter(item => item.kind === 'ACTION').map(item => item.itemId));
          const period = matrix.periods[0];
          const done = period
            ? new Set(matrix.statuses.filter(s => s.periodId === period.id && actions.has(s.itemId)).map(s => s.itemId)).size
            : 0;
          setDailyProgress({ done, total: actions.size });
        })
        .catch(() => {});
    }

    return () => controller.abort();
  }, [canReadPlan, canReadTasks, actionRevision, taskRevision, today]);

  const shortName = displayName.trim().split(/\s+/).slice(-1)[0] || displayName;
  const todayLabel = new Intl.DateTimeFormat('vi-VN', { ...dateOptions, timeZone }).format(new Date());

  return (
    <section className="day-banner shrink-0" aria-label="Tổng quan hôm nay">
      <div className="city" aria-hidden="true">
        <CityParticles />
      </div>
      <div className="relative z-10 flex flex-col">
        <div className="flex items-center gap-2 text-[13px] font-medium text-[#bed4ef]">
          <Glyph name="calendar" size={16} className="text-[#54d7ff]" />
          <span className="first-letter:uppercase">{todayLabel}</span>
        </div>
        <h1>
          Xin chào, <span>{shortName}!</span>
          <Glyph name="spark" className="sparkle-icon" />
        </h1>
        <div className="flex flex-wrap items-center gap-y-2 text-[13px] font-medium text-[#cad9ee]">
          {canReadTasks && (
            <Link
              href="/task-assignments"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[#a6e3f7]"
            >
              <Glyph name="tasks" size={17} className="text-[#80dfff]" />
              <strong className="text-[1.08em] text-white">{openTasks ?? '—'}</strong> việc đang mở
            </Link>
          )}
          {canReadPlan && (
            <Link
              href="/plan-tracking/daily"
              className={`inline-flex items-center gap-1.5 transition-colors hover:text-[#a6e3f7] ${
                canReadTasks ? 'ml-4 border-l border-[#55719a]/55 pl-4' : ''
              }`}
            >
              <Glyph name="target" size={17} className="text-[#80dfff]" />
              <strong className="text-[1.08em] text-white">
                {dailyProgress ? `${dailyProgress.done}/${dailyProgress.total}` : '—'}
              </strong>{' '}
              hành động
            </Link>
          )}
          {canReadPomodoro && (
            <Link
              href="/pomodoro"
              className={`inline-flex items-center gap-1.5 transition-colors hover:text-[#a6e3f7] ${
                canReadTasks || canReadPlan ? 'ml-4 border-l border-[#55719a]/55 pl-4' : ''
              }`}
            >
              <Glyph name="timer" size={17} className="text-[#80dfff]" />
              <strong className="text-[1.08em] text-white">{focusMinutes ?? '—'} phút</strong> tập trung
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
