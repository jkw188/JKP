'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  auditListQuerySchema, type AuditEventDto, type AuditListDto, type AuditListQuery, type AuditScope,
} from '@jkp/contracts';
import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { TablePagination, useCursorPages } from '@/components/ui/table-pagination';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { AuditEventDetails, eventLabels, formatAuditTime } from './audit-event-details';

const scopeLabels: Record<AuditScope, string> = { OWN: 'Cá nhân', SYSTEM: 'Hệ thống' };
const eventTypes = auditListQuerySchema.shape.eventType.unwrap().options;
const optionalValue = (value: string) => value.trim() || undefined;

export function AuditHistory({ scopes, timeZone, initialPage, initialError }: {
  scopes: AuditScope[];
  timeZone: string;
  initialPage?: AuditListDto;
  initialError?: string;
}) {
  const router = useRouter();
  const initialQuery = { scope: scopes[0] };
  const { register, handleSubmit, formState: { errors } } = useForm<AuditListQuery>({
    resolver: zodResolver(auditListQuerySchema), defaultValues: initialQuery,
  });
  const pages = useCursorPages<NonNullable<AuditListQuery['cursor']>>(6);
  const [query, setQuery] = useState<AuditListQuery>(initialQuery);
  const [items, setItems] = useState(initialPage?.items ?? []);
  const [nextCursor, setNextCursor] = useState(initialPage?.nextCursor);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ message: string; request: AuditListQuery; direction?: 'previous' | 'next' } | null>(
    initialError ? { message: initialError, request: initialQuery } : null,
  );
  const [selected, setSelected] = useState<string | null>(null);

  async function load(request: AuditListQuery, direction?: 'previous' | 'next') {
    setPending(true);
    setFailure(null);
    setSelected(null);
    try {
      const params = new URLSearchParams({ pageSize: '6' });
      for (const [name, value] of Object.entries(request)) if (value) params.set(name, value);
      const result = await api<AuditListDto>(`/audit-events?${params}`);
      setItems(result.items);
      if (direction === "next" && request.cursor) pages.next(request.cursor);
      else if (direction === "previous") pages.previous();
      else { setQuery({ ...request, cursor: undefined }); pages.reset(); }
      setNextCursor(result.nextCursor);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      if (error instanceof ApiError && error.status === 403) router.replace('/access-denied');
      setFailure({ message: apiMessage(error), request, direction });
    } finally {
      setPending(false);
    }
  }

  const validationMessage = errors.scope?.message ?? errors.from?.message ?? errors.to?.message
    ?? errors.eventType?.message ?? errors.objectId?.message;

  function eventRow(event: AuditEventDto) {
    const expanded = selected === event.id;
    return (
      <li key={event.id} className="border-b border-slate-200 last:border-b-0">
        <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 sm:px-5"
          aria-expanded={expanded} aria-controls={expanded ? `audit-detail-${event.id}` : undefined}
          onClick={() => setSelected(expanded ? null : event.id)}>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-slate-900">{eventLabels[event.eventType]}</span>
            <span className="block break-all text-sm text-slate-600">{event.objectId}</span>
          </span>
          <time dateTime={event.occurredAt} className="shrink-0 text-sm text-slate-600">
            {formatAuditTime(event.occurredAt, timeZone)}
          </time>
          <ChevronDown size={18} aria-hidden="true" className={expanded ? 'shrink-0 rotate-180' : 'shrink-0'} />
        </button>
        {expanded && <AuditEventDetails eventId={event.id} timeZone={timeZone} />}
      </li>
    );
  }

  return (
    <div className="workspace-page min-h-0 flex-1" aria-busy={pending}>
      <form noValidate onSubmit={handleSubmit(input => load(input))} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <fieldset disabled={pending} className="grid grid-cols-2 gap-2 xl:grid-cols-3">
          <label className="space-y-1 text-sm font-medium">
            <span>Phạm vi</span>
            <select className="form-input" {...register('scope')}>
              {scopes.map(scope => <option key={scope} value={scope}>{scopeLabels[scope]}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Từ ngày</span>
            <input type="date" className="form-input" aria-invalid={!!errors.from} {...register('from', { setValueAs: optionalValue })} />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Đến ngày</span>
            <input type="date" className="form-input" aria-invalid={!!errors.to} {...register('to', { setValueAs: optionalValue })} />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Loại sự kiện</span>
            <select className="form-input" {...register('eventType', { setValueAs: optionalValue })}>
              <option value="">Tất cả</option>
              {eventTypes.map(type => <option key={type} value={type}>{eventLabels[type]}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>ID đối tượng</span>
            <input className="form-input" maxLength={36} spellCheck={false} aria-invalid={!!errors.objectId}
              {...register('objectId', { setValueAs: optionalValue })} />
          </label>
          <div className="self-end"><Button type="submit">Lọc</Button></div>
        </fieldset>
        {validationMessage && <p role="alert" className="mt-3 text-sm text-red-700">{validationMessage}</p>}
        <p className="mt-3 text-xs text-slate-600">Múi giờ {timeZone}</p>
      </form>

      {items.length > 0 && <div className="card paginated-table-card flex flex-col"
        role="region" aria-label="Lịch sử sự kiện" tabIndex={0}>
        <ul aria-label="Sự kiện">{items.map(eventRow)}</ul>
        <TablePagination start={pages.offset + 1} end={pages.offset + items.length} page={pages.page} label="sự kiện" pending={pending}
          previous={pages.page > 1 ? () => void load({ ...query, cursor: pages.previousCursor || undefined }, 'previous') : undefined}
          next={nextCursor ? () => void load({ ...query, cursor: nextCursor }, 'next') : undefined} />
      </div>}
      {pending && <p role="status" className="text-sm text-slate-600">Đang tải lịch sử thao tác…</p>}
      {failure && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-700">{failure.message}</p>
          <Button type="button" variant="outline" onClick={() => void load(failure.request, failure.direction)}>Thử lại</Button>
        </div>
      )}
      {!pending && !failure && items.length === 0 && (
        <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Không có sự kiện phù hợp.</p>
      )}
    </div>
  );
}
