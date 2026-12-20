'use client';

import { Glyph } from '@/components/ui/glyph';


import type { NotificationDto, NotificationList, NotificationRead } from '@jkp/contracts';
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
    <div ref={container} className="relative">
      <button
        ref={bell}
        type="button"
        aria-controls={id}
        aria-expanded={open}
        aria-label={unreadCount === undefined ? 'Thông báo' : `Thông báo, ${unreadCount} chưa đọc`}
        title="Thông báo"
        className="icon-circle-btn"
        onClick={() => {
          setOpen(!open);
          if (!open && !reading) void load(unreadOnly);
        }}
      >
        <Glyph name="bell" />
        {!!unreadCount && (
          <span aria-hidden="true" className="notif-count">
            {unreadCount}
          </span>
        )}
      </button>
      <section
        id={id}
        hidden={!open}
        aria-label="Hộp thông báo"
        className="absolute right-0 top-[calc(100%+8px)] z-50 max-h-[min(28rem,65vh)] w-[min(22rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-[#414b69] bg-[#303852] shadow-[0_20px_50px_rgba(9,13,26,0.7)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#94aed7]/15 px-4 py-3">
          <h2 className="text-xs font-bold text-[#f1f5fb]">Thông báo</h2>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#a2b0cc]">
            <input
              type="checkbox"
              className="size-3.5 accent-[#64c5eb]"
              checked={unreadOnly}
              disabled={reading}
              onChange={event => {
                setUnreadOnly(event.target.checked);
                void load(event.target.checked);
              }}
            />
            Chỉ chưa đọc
          </label>
        </div>
        {loading && !page && <p role="status" className="p-4 text-xs text-[#a2b0cc]">Đang tải thông báo…</p>}
        {reading && <p role="status" className="px-4 py-2 text-xs text-[#a2b0cc]">Đang mở task…</p>}
        {error && (
          <div className="flex flex-wrap items-center gap-2 p-4">
            <p role="alert" className="text-xs text-[#e76f78]">{error.message}</p>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => (error.retryItem ? openTask(error.retryItem) : load(unreadOnly))}
            >
              Thử lại
            </Button>
          </div>
        )}
        {page?.items.length === 0 && !error && (
          <p className="p-4 text-xs text-[#a2b0cc]">
            {unreadOnly ? 'Không có thông báo chưa đọc.' : 'Chưa có thông báo.'}
          </p>
        )}
        {page && page.items.length > 0 && (
          <ul className="divide-y divide-[#94aed7]/12">
            {page.items.map(item => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void openTask(item)}
                  className={`block w-full cursor-pointer px-4 py-3 text-left transition-colors hover:bg-[#394360] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#64c5eb] ${
                    item.readAt ? '' : 'bg-[#64c5eb]/10'
                  }`}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold text-[#f1f5fb]">Task quá hạn</span>
                    {!item.readAt && <span className="text-[11px] font-semibold text-[#64c5eb]">Chưa đọc</span>}
                  </span>
                  <span className="mt-1 block whitespace-pre-wrap wrap-anywhere text-xs text-[#f1f5fb]">
                    {item.taskTitle}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-[#99a8c6]">
                    <span>
                      Hạn <time dateTime={item.dueDate}>{item.dueDate.split('-').reverse().join('/')}</time>
                    </span>
                    <time dateTime={item.createdAt}>{createdAtFormatter.format(new Date(item.createdAt))}</time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {page?.nextCursor && (
          <div className="border-t border-[#94aed7]/15 p-3">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void load(unreadOnly, page.nextCursor ?? undefined)}
            >
              {loading ? 'Đang tải thêm…' : 'Tải thêm'}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
