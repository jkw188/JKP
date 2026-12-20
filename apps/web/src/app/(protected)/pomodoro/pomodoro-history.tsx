'use client';

import { calendarDateSchema, type PomodoroDay } from '@jkp/contracts';
import { Check, Pencil } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTablePage } from '@/components/ui/table-pagination';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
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
  const formatTime = day ? new Intl.DateTimeFormat('vi-VN', { timeZone: day.timeZone, timeStyle: 'short' }) : null;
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

  const page = useTablePage(day?.items ?? [], { size: 3, resetKey: selection, label: "phiên" });

  return (
    <section aria-labelledby="pomodoro-history-title" className="card pomo-table-card">
      <div className="section-head">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 id="pomodoro-history-title" className="section-title-accent">Lịch sử phiên theo ngày</h2>
          {day && <p className="pomo-summary" title={"Múi giờ " + day.timeZone}>
            Hoàn tất <strong className="text-[#65c6a5]">{numberFormat.format(day.focusCount)} ({numberFormat.format(day.focusMinutes)}p)</strong>
            {" · Tổng "}<strong className="text-[#64c5eb]">{formatPomodoroDuration(totalFocused)}</strong>
          </p>}
        </div>
        <div className="filter-group">
          <input type="date" min="0001-01-01" max="9999-12-31" value={selection || day?.date || ""}
            aria-label="Ngày xem lịch sử" className="field-input mono h-7 text-[11.5px]"
            onChange={event => {
              const value = event.currentTarget.value;
              if (!value || calendarDateSchema.safeParse(value).success) setSelection(value);
            }} />
          <button type="button" className="btn-slate h-7 px-2.5" aria-pressed={!selection}
            onClick={() => { setSelection(""); setRetry(value => value + 1); }}>Hôm nay</button>
        </div>
      </div>

      <div className="paged-table-box">
        {!current && <p role="status" className="pomo-empty">Đang tải lịch sử…</p>}
        {current && "error" in current && <div className="pomo-empty flex items-center gap-2">
          <p role="alert">{apiMessage(current.error)}</p>
          <Button type="button" variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
        </div>}
        {day && formatTime && <>
          <div className="paged-table-scroll">
            <table aria-label="Các phiên đã kết thúc" className="d-table w-full whitespace-nowrap">
              <thead><tr>
                {["Kết thúc", "Loại phiên", "Block", "Thời gian", "Kết quả"].map(label => <th scope="col" key={label}>{label}</th>)}
              </tr></thead>
              <tbody>
                {page.rows.map(item => {
                  const focused = focusedMilliseconds(item);
                  const completed = item.status === "COMPLETED";
                  return (
                    <tr key={item.id}>
                      <td className="mono"><time dateTime={item.endedAt}>{formatTime.format(new Date(item.endedAt))}</time></td>
                      <td>{pomodoroTypeLabels[item.type]}</td>
                      <td onDoubleClick={canWrite ? () => startEditBlocks(item) : undefined}>
                        <div className="flex items-center gap-1.5">
                          {item.blocks.length ? <span className="badge badge-cyan badge-mono" title={item.blocks.map(block => block.code).join(", ")}>
                            {item.blocks[0].code}{item.blocks.length > 1 ? " +" + (item.blocks.length - 1) : ""}
                          </span> : <span className="pomo-summary">{ungroupedLabel}</span>}
                          {canWrite && <button type="button" className="pomo-edit-block" aria-label="Sửa Block của phiên"
                            onClick={() => startEditBlocks(item)}><Pencil size={12} aria-hidden="true" /></button>}
                        </div>
                      </td>
                      <td className="mono">{focused === null ? "?" : formatPomodoroDuration(focused)}</td>
                      <td><span className={"badge " + (completed ? "badge-ok" : "badge-warn")}>{completed ? "Hoàn tất" : "Dừng sớm"}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!day.items.length && <p className="pomo-empty">Chưa có phiên kết thúc trong ngày này.</p>}
          {page.footer}
        </>}
      </div>
      {editingSessionId && (
        <WorkspaceDialog title="Sửa Block của phiên" onClose={cancelEditBlocks} size="md">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Block của phiên">
            {blocks.map(block => {
              const selected = draftBlockIds.includes(block.id);
              return <button key={block.id} type="button" disabled={savingBlocks} aria-pressed={selected}
                title={block.name} onClick={() => toggleDraftBlock(block.id)} className={"badge badge-mono cursor-pointer " + (selected ? "badge-cyan" : "")}>
                {selected && <Check size={11} aria-hidden="true" />}{block.code}
              </button>;
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" disabled={savingBlocks} onClick={() => void saveSessionBlocks(editingSessionId)}>Lưu</Button>
            <Button type="button" variant="outline" disabled={savingBlocks} onClick={() => setDraftBlockIds([])}>Bỏ chọn hết</Button>
          </div>
        </WorkspaceDialog>
      )}
    </section>
  );
}
