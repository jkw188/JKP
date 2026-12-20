'use client';

import { calendarDateSchema, type PomodoroDay } from '@jkp/contracts';
import { Check, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, apiMessage } from '@/lib/api';
import { formatPomodoroDuration, pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';
import { usePomodoro } from './pomodoro-provider';

type DayResult = { selection: string } & ({ day: PomodoroDay } | { error: unknown });
type DayItem = PomodoroDay['items'][number];
const numberFormat = new Intl.NumberFormat('vi-VN');

function focusedMilliseconds(item: DayItem) {
  if (item.type !== 'FOCUS') return null;
  return item.elapsedMilliseconds ?? (item.status === 'COMPLETED' ? item.durationSeconds * 1_000 : null);
}

export function PomodoroHistory({ revision }: { revision: number }) {
  const router = useRouter();
  const toast = useToast();
  const { canWrite, blocks, refresh: refreshTimer } = usePomodoro();
  const [selection, setSelection] = useState('');
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<DayResult>();
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [draftBlockIds, setDraftBlockIds] = useState<string[]>([]);
  const [savingBlocks, setSavingBlocks] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = selection ? `?date=${encodeURIComponent(selection)}` : '';
    void api<PomodoroDay>(`/pomodoro/sessions${query}`, { signal }).then(day => {
      if (!signal.aborted) setResult({ selection, day });
    }).catch(error => {
      if (signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      setResult({ selection, error });
    });
    return () => controller.abort();
  }, [selection, retry, revision, router]);

  const current = result?.selection === selection ? result : undefined;
  const day = current && 'day' in current ? current.day : undefined;
  const formatTime = day ? new Intl.DateTimeFormat('vi-VN', { timeZone: day.timeZone, timeStyle: 'medium' }) : null;
  const totalFocused = day?.items.reduce((sum, item) => sum + (focusedMilliseconds(item) ?? 0), 0) ?? 0;

  function startEditBlocks(item: DayItem) {
    if (!canWrite || savingBlocks) return;
    setEditingSessionId(item.id);
    setDraftBlockIds(item.blocks.map(block => block.id));
  }

  function cancelEditBlocks() {
    if (savingBlocks) return;
    setEditingSessionId(null);
    setDraftBlockIds([]);
  }

  function toggleDraftBlock(blockId: string) {
    setDraftBlockIds(prev => (prev.includes(blockId) ? prev.filter(id => id !== blockId) : [...prev, blockId]));
  }

  async function saveSessionBlocks(sessionId: string) {
    if (!canWrite || savingBlocks) return;
    setSavingBlocks(true);
    try {
      await api(`/pomodoro/sessions/${sessionId}/blocks`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blockIds: draftBlockIds }),
      });
      setEditingSessionId(null);
      setDraftBlockIds([]);
      setRetry(value => value + 1);
      refreshTimer();
      toast.success('Đã cập nhật Block cho phiên Pomodoro.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      toast.error(apiMessage(error));
    } finally {
      setSavingBlocks(false);
    }
  }

  return (
    <section aria-labelledby="pomodoro-history-title" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="pomodoro-history-title" className="text-lg font-semibold">Lịch sử theo ngày</h2>
          {day && <p className="mt-1 text-sm text-slate-600">{day.timeZone}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm font-medium">
            Ngày xem
            <input
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={selection || day?.date || ''}
              className="mt-1 block min-h-11 rounded-lg border border-slate-300 px-3"
              onChange={event => {
                const value = event.currentTarget.value;
                if (!value || calendarDateSchema.safeParse(value).success) {
                  setEditingSessionId(null);
                  setSelection(value);
                }
              }}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            aria-pressed={!selection}
            onClick={() => {
              setEditingSessionId(null);
              setSelection('');
              setRetry(value => value + 1);
            }}
          >
            Hôm nay
          </Button>
        </div>
      </div>

      {!current && <p role="status" className="text-sm text-slate-600">Đang tải lịch sử…</p>}
      {current && 'error' in current && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{apiMessage(current.error)}</p>
          <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </div>
      )}
      {day && formatTime && (
        <>
          <dl className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Phiên tập trung hoàn tất</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{numberFormat.format(day.focusCount)}</dd>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Phút tập trung hoàn tất</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{numberFormat.format(day.focusMinutes)}</dd>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <dt className="text-sm text-slate-700">Tổng thời gian tập trung (gồm dừng sớm)</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-teal-900">{formatPomodoroDuration(totalFocused)}</dd>
            </div>
          </dl>

          {day.byBlock.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Tập trung theo Block</h3>
              <ul className="mt-2 flex flex-wrap gap-2 text-sm">
                {day.byBlock.map(group => (
                  <li
                    key={group.block?.id ?? 'unassigned'}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2"
                  >
                    {group.block ? (
                      <span
                        title={group.block.name}
                        className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-teal-900"
                      >
                        {group.block.code}
                      </span>
                    ) : (
                      <span className="font-medium text-slate-600">{ungroupedLabel}</span>
                    )}
                    <span className="text-slate-700">
                      · {numberFormat.format(group.focusCount)} hoàn tất
                      {group.stoppedCount > 0 ? ` (+${numberFormat.format(group.stoppedCount)} dừng sớm)` : ''}
                      {' · '}{formatPomodoroDuration(group.focusedMilliseconds)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {day.items.length === 0 ? (
            <p className="text-sm text-slate-600">Chưa có phiên kết thúc trong ngày này.</p>
          ) : (
            <div className="space-y-2">
              {canWrite && (
                <p className="text-xs text-slate-500">
                  Nhấp đúp vào ô trong cột <strong>Block</strong> để chỉnh sửa Block cho phiên Pomodoro.
                </p>
              )}
              <div className="overflow-x-auto">
                <table aria-label="Các phiên đã kết thúc" className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-slate-600">
                    <tr>
                      <th scope="col" className="whitespace-nowrap py-2 pr-4 font-medium">Kết thúc</th>
                      <th scope="col" className="whitespace-nowrap py-2 pr-4 font-medium">Loại phiên</th>
                      <th scope="col" className="min-w-52 py-2 pr-4 font-medium">Block</th>
                      <th scope="col" className="whitespace-nowrap py-2 pr-4 font-medium">Thời gian tập trung</th>
                      <th scope="col" className="whitespace-nowrap py-2 font-medium">Kết quả</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {day.items.map(item => {
                      const focused = focusedMilliseconds(item);
                      const isEditing = editingSessionId === item.id;
                      return (
                        <tr key={item.id}>
                          <td className="whitespace-nowrap py-3 pr-4 align-top tabular-nums">
                            <time dateTime={item.endedAt}>{formatTime.format(new Date(item.endedAt))}</time>
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 align-top">{pomodoroTypeLabels[item.type]}</td>
                          <td
                            onDoubleClick={() => {
                              if (!isEditing) startEditBlocks(item);
                            }}
                            title={canWrite && !isEditing ? 'Nhấp đúp để chỉnh sửa Block' : undefined}
                            className={`py-2.5 pr-4 align-top ${
                              canWrite && !isEditing ? 'cursor-pointer rounded hover:bg-teal-50/60' : ''
                            }`}
                          >
                            {isEditing ? (
                              <div
                                className="space-y-2 rounded-lg border border-teal-400 bg-teal-50/40 p-2"
                                onKeyDown={event => {
                                  if (event.key === 'Escape') {
                                    event.preventDefault();
                                    cancelEditBlocks();
                                  }
                                }}
                              >
                                <div className="flex flex-wrap gap-1">
                                  {blocks.map(block => {
                                    const selected = draftBlockIds.includes(block.id);
                                    return (
                                      <button
                                        key={block.id}
                                        type="button"
                                        disabled={savingBlocks}
                                        aria-pressed={selected}
                                        title={block.name}
                                        onClick={() => toggleDraftBlock(block.id)}
                                        className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 font-mono text-xs font-semibold transition-colors disabled:opacity-50 ${
                                          selected
                                            ? 'border-teal-600 bg-teal-700 text-white'
                                            : 'border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50'
                                        }`}
                                      >
                                        {selected && <Check size={11} aria-hidden="true" />}
                                        {block.code}
                                      </button>
                                    );
                                  })}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Button
                                    type="button"
                                    disabled={savingBlocks}
                                    onClick={() => void saveSessionBlocks(item.id)}
                                    className="min-h-7 px-2.5 py-0.5 text-xs"
                                  >
                                    <Check size={12} aria-hidden="true" />
                                    {savingBlocks ? 'Đang lưu…' : 'Lưu'}
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    disabled={savingBlocks}
                                    onClick={cancelEditBlocks}
                                    className="min-h-7 px-2.5 py-0.5 text-xs"
                                  >
                                    <X size={12} aria-hidden="true" />
                                    Hủy
                                  </Button>
                                  {draftBlockIds.length > 0 && (
                                    <button
                                      type="button"
                                      disabled={savingBlocks}
                                      onClick={() => setDraftBlockIds([])}
                                      className="ml-auto cursor-pointer text-xs text-slate-600 hover:text-slate-900 hover:underline disabled:opacity-50"
                                    >
                                      Bỏ chọn hết
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : item.blocks.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {item.blocks.map(block => (
                                  <span
                                    key={block.id}
                                    title={block.name}
                                    className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-teal-900"
                                  >
                                    {block.code}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-500">{ungroupedLabel}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap py-3 pr-4 align-top tabular-nums">
                            {focused === null ? '—' : formatPomodoroDuration(focused)}
                          </td>
                          <td className={`whitespace-nowrap py-3 align-top ${item.status === 'COMPLETED' ? 'text-teal-800' : 'text-amber-700'}`}>
                            {item.status === 'COMPLETED' ? 'Hoàn tất' : 'Dừng sớm'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
