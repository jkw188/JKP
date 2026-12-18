'use client';

import {
  actionStatusSchema, applicationDate, periodTypeSchema, type ActionStatus, type ActionStatusDto, type PeriodType,
  type PlanPeriodDto, type PlanTrackingDto, type TrackingRowDto,
} from '@jkp/contracts';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { periodLabels, savePlan, statusLabels } from '@/lib/action-management';
import { api, apiMessage } from '@/lib/api';
import { PeriodDates } from '../quarter-projects/_components/period-dates';

type LoadState<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

function usePlanData<T>(path: string) {
  const [result, setResult] = useState<LoadState<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    api<T>(path, { signal: request.signal }).then(data => {
      if (!request.signal.aborted) setResult({ status: 'ready', data });
    }).catch(error => {
      if (!request.signal.aborted) setResult({ status: 'error', message: apiMessage(error) });
    });
    return () => request.abort();
  }, [path, attempt]);

  function retry() {
    setResult({ status: 'loading' });
    setAttempt(value => value + 1);
  }
  return { result, retry };
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="alert" className="text-sm text-red-700">{message}</p>
      <Button type="button" variant="outline" onClick={retry}>Thử lại</Button>
    </div>
  );
}

export function PlanTracking({ canWrite, requestedDate, requestedPeriod }: {
  canWrite: boolean; requestedDate?: string; requestedPeriod?: { type: PeriodType; id: string };
}) {
  const [periodType, setPeriodType] = useState<PeriodType>(requestedPeriod?.type ?? (requestedDate ? 'DAY' : 'WEEK'));
  return (
    <>
      <div className="max-w-xs">
        <label htmlFor="tracking-type" className="mb-2 block text-sm font-semibold">Loại kỳ</label>
        <select id="tracking-type" className="form-input" value={periodType}
          onChange={event => setPeriodType(periodTypeSchema.parse(event.target.value))}>
          {periodTypeSchema.options.map(type => <option key={type} value={type}>{periodLabels[type]}</option>)}
        </select>
      </div>
      <PeriodSelection key={periodType} type={periodType} canWrite={canWrite}
        requestedPeriodId={requestedPeriod?.type === periodType ? requestedPeriod.id : undefined}
        requestedDate={periodType === 'DAY' ? requestedDate : undefined} />
    </>
  );
}

function PeriodSelection({ type, canWrite, requestedDate, requestedPeriodId }: {
  type: PeriodType; canWrite: boolean; requestedDate?: string; requestedPeriodId?: string;
}) {
  const { result, retry } = usePlanData<{ items: PlanPeriodDto[] }>(`/plan-periods?type=${type}`);
  const [periodId, setPeriodId] = useState(requestedPeriodId ?? '');
  if (result.status === 'loading') return <p role="status" className="mt-5 text-sm text-slate-600">Đang tải lịch…</p>;
  if (result.status === 'error') return <div className="mt-5"><LoadError message={result.message} retry={retry} /></div>;
  const { items } = result.data;
  if (!items.length) return <p className="mt-5 text-sm text-slate-600">Lịch kế hoạch chưa có kỳ thuộc loại này.</p>;

  const date = requestedDate ?? applicationDate();
  const activePeriod = periodId
    ? items.find(item => item.id === periodId)
    : items.find(item => item.startDate <= date && item.endDate >= date) ?? (requestedDate ? undefined : items[0]);
  return (
    <>
      <div className="max-w-xs">
        <label htmlFor="tracking-period" className="mb-2 block text-sm font-semibold">Kỳ kế hoạch</label>
        <select id="tracking-period" className="form-input" value={activePeriod?.id ?? ''}
          onChange={event => setPeriodId(event.target.value)}>
          {!activePeriod && <option value="" disabled>Chọn kỳ kế hoạch</option>}
          {items.map(item => <option key={item.id} value={item.id}>{item.label} ({item.startDate})</option>)}
        </select>
      </div>
      {activePeriod ? (
        <section aria-labelledby="tracking-period-title" className="workspace-page min-h-0 flex-1">
          <div>
            <h2 id="tracking-period-title" className="text-xl font-semibold">{activePeriod.label}</h2>
            <p className="mt-1 text-sm text-slate-600"><PeriodDates {...activePeriod} /></p>
          </div>
          <TrackingGrid key={activePeriod.id} periodId={activePeriod.id} canWrite={canWrite} />
        </section>
      ) : (
        <p className="mt-5 text-sm text-slate-600">
          {periodId ? 'Kỳ kế hoạch này không còn khả dụng.' : `Lịch kế hoạch chưa có kỳ ngày cho ${date}.`}
        </p>
      )}
    </>
  );
}

function TrackingGrid({ periodId, canWrite }: { periodId: string; canWrite: boolean }) {
  const path = `/plan-tracking?periodId=${periodId}`;
  const { result, retry } = usePlanData<PlanTrackingDto>(path);
  if (result.status === 'loading') return <p role="status" className="text-sm text-slate-600">Đang tải các mục theo dõi…</p>;
  if (result.status === 'error') return <LoadError message={result.message} retry={retry} />;
  if (!result.data.items.length) return <p className="text-sm text-slate-600">Chưa có mục theo dõi trong kỳ này.</p>;

  return (
    <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
      role="region" aria-label="Bảng theo dõi kế hoạch" tabIndex={0}>
      <table className="w-full min-w-120 text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Action</th>
            <th scope="col" className="px-4 py-3 font-semibold">Chỉ tiêu</th>
            <th scope="col" className="w-48 px-4 py-3 font-semibold">Trạng thái</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {result.data.items.map(item => (
            <tr key={item.itemId} className={item.kind === 'FIELD_REVIEW' ? 'bg-slate-50' : undefined}>
              <th scope="row" className="px-4 py-3 align-top font-medium wrap-anywhere">
                {item.name}
                <span className="mt-1 block text-xs font-normal text-slate-600">{item.fieldName}</span>
              </th>
              <td className="px-4 py-3 align-top text-slate-700 whitespace-pre-wrap wrap-anywhere">{item.targetText ?? '—'}</td>
              <td className="px-4 py-2 align-top">
                {canWrite
                  ? <StatusCell periodId={periodId} item={item} />
                  : <span className="inline-block py-1">{item.status ? statusLabels[item.status] : '—'}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusCell({ periodId, item }: { periodId: string; item: TrackingRowDto }) {
  const [status, setStatus] = useState(item.status);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();

  async function update(nextStatus: ActionStatus | null) {
    setSaving(true);
    setNotice(undefined);
    try {
      const saved = await savePlan<ActionStatusDto>(
        `/plan-tracking/${periodId}/items/${item.itemId}/status`, 'PUT', { status: nextStatus },
      );
      setStatus(saved.status);
      setNotice({ error: false, message: 'Đã lưu.' });
    } catch (error) {
      setNotice({ error: true, message: apiMessage(error) });
      // Reload only this row so a failed save cannot overwrite another row that is being edited.
      const current = await api<PlanTrackingDto>(`/plan-tracking?periodId=${periodId}`).catch(() => undefined);
      const row = current?.items.find(candidate => candidate.itemId === item.itemId);
      if (row) setStatus(row.status);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <select className="form-input" value={status ?? ''} disabled={saving}
        aria-label={`Trạng thái ${item.name} (${item.fieldName})`}
        onChange={event => {
          const next = event.target.value;
          void update(next ? actionStatusSchema.parse(next) : null);
        }}>
        <option value="">Trống</option>
        {actionStatusSchema.options.map(option => <option key={option} value={option}>{statusLabels[option]}</option>)}
      </select>
      {saving && <p role="status" className="mt-1 text-xs text-slate-600">Đang lưu…</p>}
      {notice && <p role={notice.error ? 'alert' : 'status'}
        className={`mt-1 wrap-anywhere text-xs ${notice.error ? 'text-red-700' : 'text-teal-800'}`}>{notice.message}</p>}
    </>
  );
}
