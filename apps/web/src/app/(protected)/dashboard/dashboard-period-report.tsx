'use client';

import {
  calendarDateFormatter, periodTypeSchema, type EffectivePreferences, type PeriodReportDto,
  type PeriodType, type PlanPeriodDto,
} from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { periodLabels } from '@/lib/action-management';
import { api, ApiError, apiMessage } from '@/lib/api';
import { PeriodDates } from '../quarter-projects/_components/period-dates';
import { ReportSections } from './report-sections';

type LoadResult<T> = { data: T } | { error: unknown };

function useReportData<T>(load: (signal: AbortSignal) => Promise<T>) {
  const router = useRouter();
  const [result, setResult] = useState<LoadResult<T>>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    load(request.signal).then(data => {
      if (!request.signal.aborted) setResult({ data });
    }).catch(error => {
      if (request.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      setResult({ error });
    });
    return () => request.abort();
  }, [load, router, attempt]);

  function refresh() {
    setResult(undefined);
    setAttempt(value => value + 1);
  }

  return { result, refresh };
}

function reportErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 403) return 'Bạn không có quyền đọc báo cáo.';
  if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
    return 'Kỳ kế hoạch không còn khả dụng. Hãy chọn kỳ khác.';
  }
  return apiMessage(error);
}

function canRetry(error: unknown) {
  return !(error instanceof ApiError && [400, 401, 403, 404].includes(error.status));
}

type SourceAccess = { canReadPlan: boolean; canReadLogs: boolean };

export function DashboardPeriodReport({ canReadPlan, canReadLogs }: SourceAccess) {
  const [type, setType] = useState<PeriodType>('DAY');
  return (
    <section aria-labelledby="period-report-title" className="space-y-4">
      <h2 id="period-report-title" className="text-xl font-semibold">Báo cáo hiệu suất</h2>
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="max-w-xs">
          <label htmlFor="report-type" className="mb-1.5 block text-sm font-semibold">Loại kỳ</label>
          <select id="report-type" className="form-input" value={type}
            onChange={event => setType(periodTypeSchema.parse(event.currentTarget.value))}>
            {periodTypeSchema.options.map(option => <option key={option} value={option}>{periodLabels[option]}</option>)}
          </select>
        </div>
        <PeriodSelection key={type} type={type} canReadPlan={canReadPlan} canReadLogs={canReadLogs} />
      </div>
    </section>
  );
}

function PeriodSelection({ type, canReadPlan, canReadLogs }: SourceAccess & { type: PeriodType }) {
  const [periodId, setPeriodId] = useState('');
  const load = useCallback(async (signal: AbortSignal) => {
    const [{ items }, { timeZone }] = await Promise.all([
      api<{ items: PlanPeriodDto[] }>(`/plan-periods?type=${type}`, { signal }),
      api<EffectivePreferences>('/me/preferences', { signal }),
    ]);
    return { items, today: calendarDateFormatter(timeZone)(new Date()) };
  }, [type]);
  const { result, refresh } = useReportData(load);

  if (!result) return <p role="status" className="text-sm text-slate-600">Đang tải kỳ kế hoạch…</p>;
  if ('error' in result) return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-red-700">{reportErrorMessage(result.error)}</p>
      {canRetry(result.error) && <Button type="button" variant="outline" onClick={refresh}>Thử lại</Button>}
    </div>
  );

  const { items, today } = result.data;
  if (!items.length) return (
    <p className="text-sm text-slate-600">
      Chưa có kỳ {periodLabels[type].toLowerCase()} trong lịch kế hoạch.{' '}
      {canReadPlan
        ? <><Link href="/action-plan" className="font-semibold text-teal-800 underline">Mở Action Plan</Link> hoặc nạp lịch kế hoạch theo hướng dẫn US-02.</>
        : 'Liên hệ người có quyền Action Plan để thiết lập lịch.'}
    </p>
  );
  const period = periodId
    ? items.find(item => item.id === periodId)
    : items.find(item => item.startDate <= today && today <= item.endDate);

  return (
    <>
      <div className="max-w-xs">
        <label htmlFor="report-period" className="mb-1.5 block text-sm font-semibold">Kỳ kế hoạch</label>
        <select id="report-period" className="form-input" value={period?.id ?? ''}
          onChange={event => setPeriodId(event.currentTarget.value)}>
          {!period && <option value="" disabled>Chọn kỳ kế hoạch</option>}
          {items.map(item => <option key={item.id} value={item.id}>{item.label} ({item.startDate})</option>)}
        </select>
      </div>
      {period && <SelectedReport key={`${period.id}:${canReadLogs}`} period={period} />}
    </>
  );
}

function SelectedReport({ period }: { period: PlanPeriodDto }) {
  const load = useCallback((signal: AbortSignal) =>
    api<PeriodReportDto>(`/reports/period-overview?periodId=${period.id}`, { signal }), [period.id]);
  const { result, refresh } = useReportData(load);
  const error = result && 'error' in result ? result : undefined;
  const report = result && 'data' in result ? result.data : undefined;
  const dates = report?.period ?? period;

  return (
    <div className="space-y-4 border-t border-slate-200 pt-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{dates.label}</h3>
          <p className="mt-1 text-sm text-slate-600"><PeriodDates {...dates} /></p>
        </div>
        {(!error || canRetry(error.error)) && (
          <Button type="button" variant="outline" onClick={refresh} disabled={!result}>
            {error ? 'Thử lại' : 'Làm mới'}
          </Button>
        )}
      </div>
      {!result && <p role="status" className="text-sm text-slate-600">Đang tải báo cáo…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{reportErrorMessage(error.error)}</p>}
      {report && <ReportSections report={report} />}
    </div>
  );
}
