'use client';

import type { AuditEventDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

export const eventLabels = {
  FEATURE_POLICY_CHANGED: 'Đổi cấu hình chức năng',
  ACTION_PERIOD_STATUS_CHANGED: 'Đổi trạng thái Action theo kỳ',
} satisfies Record<AuditEventDto['eventType'], string>;

const stateLabels: Record<string, string> = {
  ENABLED: 'Bật',
  LOCKED: 'Khóa',
  DISABLED: 'Tắt',
  NEW: 'Mới',
  PARTIAL: 'Một phần',
  FINISHED: 'Hoàn thành',
  REST: 'Nghỉ',
};

export function formatAuditTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone, dateStyle: 'short', timeStyle: 'medium',
  }).format(new Date(value));
}

export function AuditEventDetails({ eventId, timeZone }: { eventId: string; timeZone: string }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ event: AuditEventDto } | { error: string; retry: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<AuditEventDto>(`/audit-events/${eventId}`, { signal: controller.signal })
      .then(event => { if (!controller.signal.aborted) setResult({ event }); })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        if (error instanceof ApiError && error.status === 403) router.replace('/access-denied');
        const unavailable = error instanceof ApiError && error.status === 404;
        setResult({ error: unavailable ? 'Bản ghi lịch sử không khả dụng.' : apiMessage(error), retry: !unavailable });
      });
    return () => controller.abort();
  }, [attempt, eventId, router]);

  const style = 'border-t border-slate-200 bg-slate-50 p-4 text-sm sm:px-5';
  if (!result) return <p id={`audit-detail-${eventId}`} role="status" className={style}>Đang tải chi tiết…</p>;
  if ('error' in result) return (
    <div id={`audit-detail-${eventId}`} className={style}>
      <p role="alert" className="text-red-700">{result.error}</p>
      {result.retry && <Button type="button" variant="outline" className="mt-2" onClick={() => {
        setResult(null);
        setAttempt(value => value + 1);
      }}>Thử lại</Button>}
    </div>
  );

  const { event } = result;
  const details = event.details;
  const fields = [
    { label: 'Tài khoản thao tác', value: event.actorAccountId },
    { label: 'Thời điểm', value: <time dateTime={event.occurredAt}>{formatAuditTime(event.occurredAt, timeZone)}</time> },
    { label: 'Đối tượng', value: event.objectType === 'FEATURE_POLICY' ? `Action Log (${event.objectId})` : event.objectId },
    ...('periodId' in details
      ? [{ label: 'ID kỳ', value: details.periodId }]
      : [{ label: 'Revision', value: details.revision }]),
    { label: 'Trước', value: details.before === null ? 'Trống' : (stateLabels[details.before] ?? details.before) },
    { label: 'Sau', value: details.after === null ? 'Trống' : (stateLabels[details.after] ?? details.after) },
  ];
  return (
    <dl id={`audit-detail-${eventId}`} className={`${style} grid gap-3 sm:grid-cols-2`}>
      {fields.map(({ label, value }) => (
        <div key={label}>
          <dt className="font-medium text-slate-600">{label}</dt>
          <dd className="break-all text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
