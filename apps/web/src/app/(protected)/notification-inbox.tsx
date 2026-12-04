'use client';

import type { NotificationDto, NotificationList, NotificationRead } from '@jkp/contracts';
import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const notificationsPath = '/notifications';
const createdAtFormatter = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

type InboxError = { message: string; retryItem?: NotificationDto };

export function NotificationInbox() {
  const router = useRouter();
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const bell = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController>(null);
  const [open, setOpen] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>();
  const [page, setPage] = useState<NotificationList>();
  const [loading, setLoading] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<InboxError>();

  const showError = useCallback((cause: unknown, retryItem?: NotificationDto) => {
    if (cause instanceof ApiError && (cause.status === 401 || cause.status === 403)) {
      setPage(undefined);
      setUnreadCount(undefined);
      if (cause.status === 401) {
        router.replace('/login');
        return;
      }
    }
    const unavailable = cause instanceof ApiError && (cause.status === 403 || cause.status === 404);
    setError({ message: apiMessage(cause), retryItem: unavailable ? undefined : retryItem });
  }, [router]);

  const load = useCallback(async (filter: boolean, cursor?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError(undefined);
    setLoading(true);
    if (!cursor) setPage(undefined);
    const query = new URLSearchParams({ unreadOnly: String(filter) });
    if (cursor) query.set('cursor', cursor);
    try {
      const result = await api<NotificationList>(`${notificationsPath}?${query}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setUnreadCount(result.unreadCount);
      setPage(current => cursor && current ? { ...result, items: [...current.items, ...result.items] } : result);
    } catch (cause) {
      if (!controller.signal.aborted) showError(cause);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void load(false);
    return () => request.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    function dismissWithEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      bell.current?.focus();
    }
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissWithEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissWithEscape);
    };
  }, [open]);

  async function openTask(notification: NotificationDto) {
    const controller = new AbortController();
    request.current = controller;
    setError(undefined);
    setReading(true);
    try {
      const { item, unreadCount } = await api<NotificationRead>(`${notificationsPath}/${notification.id}/read`, {
        method: 'PUT', signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setUnreadCount(unreadCount);
      setOpen(false);
      router.push(`/task-assignments?${new URLSearchParams({ taskId: item.taskId })}`);
    } catch (cause) {
      if (!controller.signal.aborted) showError(cause, notification);
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  }

  const busy = loading || reading;

  return (
    <div ref={container}>
      <button ref={bell} type="button" aria-controls={id} aria-expanded={open}
        aria-label={unreadCount === undefined ? 'Thông báo' : `Thông báo, ${unreadCount} chưa đọc`}
        className="relative grid size-11 place-items-center rounded-lg border border-slate-200 text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-teal-700"
        onClick={() => {
          setOpen(!open);
          if (!open && !reading) void load(unreadOnly);
        }}>
        <Bell size={19} aria-hidden="true" />
        {!!unreadCount && (
          <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 rounded-full bg-teal-800 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-white">
            {unreadCount}
          </span>
        )}
      </button>
      <section id={id} hidden={!open} aria-label="Hộp thông báo"
        className="absolute right-5 top-full z-20 mt-2 max-h-[min(28rem,65vh)] w-[calc(100%-2.5rem)] max-w-sm overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg sm:right-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-semibold">Thông báo</h2>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="size-4 accent-teal-800" checked={unreadOnly} disabled={reading}
              onChange={event => {
                setUnreadOnly(event.target.checked);
                void load(event.target.checked);
              }} />
            Chỉ chưa đọc
          </label>
        </div>
        {loading && !page && <p role="status" className="p-4 text-sm text-slate-600">Đang tải thông báo…</p>}
        {reading && <p role="status" className="px-4 py-2 text-sm text-slate-600">Đang mở task…</p>}
        {error && (
          <div className="flex flex-wrap items-center gap-2 p-4">
            <p role="alert" className="text-sm text-red-700">{error.message}</p>
            <Button type="button" variant="outline" disabled={busy}
              onClick={() => error.retryItem ? openTask(error.retryItem) : load(unreadOnly)}>
              Thử lại
            </Button>
          </div>
        )}
        {page?.items.length === 0 && !error && (
          <p className="p-4 text-sm text-slate-600">{unreadOnly ? 'Không có thông báo chưa đọc.' : 'Chưa có thông báo.'}</p>
        )}
        {page && page.items.length > 0 && (
          <ul className="divide-y divide-slate-100">
            {page.items.map(item => (
              <li key={item.id}>
                <button type="button" disabled={busy} onClick={() => void openTask(item)}
                  className={`block w-full px-4 py-3 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700 ${item.readAt ? '' : 'bg-teal-50'}`}>
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold">Task quá hạn</span>
                    {!item.readAt && <span className="text-xs font-semibold text-teal-800">Chưa đọc</span>}
                  </span>
                  <span className="mt-1 block whitespace-pre-wrap wrap-anywhere text-sm">{item.taskTitle}</span>
                  <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600">
                    <span>Hạn <time dateTime={item.dueDate}>{item.dueDate.split('-').reverse().join('/')}</time></span>
                    <time dateTime={item.createdAt}>{createdAtFormatter.format(new Date(item.createdAt))}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {page?.nextCursor && (
          <div className="border-t border-slate-100 p-3">
            <Button type="button" variant="outline" disabled={busy}
              onClick={() => void load(unreadOnly, page.nextCursor ?? undefined)}>
              {loading ? 'Đang tải thêm…' : 'Tải thêm'}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
