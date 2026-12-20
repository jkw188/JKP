'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import type { Block, BlockingTime, TodayBlocking, TodayBlockingUpdate } from '@jkp/contracts';
import { blockingImportTimeSchema } from '@jkp/contracts';
import { Check, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, apiMessage } from '@/lib/api';
import { blockCatalogPath, blockingWeekdayLabels, clockTimeInputSchema, formatBlockingTime } from '@/lib/blocking';

const todayPath = '/blocking/today';
const cellInputClass = 'w-full rounded border border-teal-600 bg-white px-2 py-1 text-sm text-slate-900 outline-none ring-2 ring-teal-100';

type CellField = 'startMinute' | 'endMinute' | 'blockId' | 'note';
type EditingCell = { index: number; field: CellField };
type Draft = { startMinute: string; endMinute: string; blockId: string; note: string };

function toDraft(slot: BlockingTime): Draft {
  return {
    startMinute: formatBlockingTime(slot.startMinute),
    endMinute: formatBlockingTime(slot.endMinute),
    blockId: slot.blockId,
    note: slot.note ?? '',
  };
}

function parseDrafts(drafts: Draft[]): { slots: BlockingTime[] } | { error: string } {
  const slots: BlockingTime[] = [];
  for (const [index, draft] of drafts.entries()) {
    const start = clockTimeInputSchema.safeParse(draft.startMinute.trim());
    const end = clockTimeInputSchema.safeParse(draft.endMinute.trim());
    if (!start.success || !end.success) return { error: `Dòng ${index + 1}: nhập giờ theo dạng HH:mm.` };
    if (!draft.blockId) return { error: `Dòng ${index + 1}: chọn khối.` };
    const note = draft.note.trim();
    const parsed = blockingImportTimeSchema.safeParse({
      startMinute: start.data,
      endMinute: end.data,
      blockCode: 'X',
      note: note || undefined,
    });
    if (!parsed.success) return { error: `Dòng ${index + 1}: ${parsed.error.issues[0].message}` };
    slots.push({
      startMinute: start.data,
      endMinute: end.data,
      blockId: draft.blockId,
      ...(note ? { note } : {}),
    });
  }
  return { slots };
}

export function TodayBlockingPanel({ canWrite, onChanged }: { canWrite: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [today, setToday] = useState<TodayBlocking>();
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [busy, setBusy] = useState(true);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [addingDraft, setAddingDraft] = useState<Draft | null>(null);
  const committingRef = useRef(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true);
    try {
      const [current, catalog] = await Promise.all([
        api<TodayBlocking>(todayPath, { signal }),
        api<Block[]>(blockCatalogPath, { signal }),
      ]);
      if (signal?.aborted) return;
      setToday(current);
      setBlocks(catalog);
    } catch (failure) {
      if (!signal?.aborted) toast.error(apiMessage(failure));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [toast]);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  const blockById = new Map(blocks.map(block => [block.id, block]));

  async function saveSlots(slots: BlockingTime[], message: string): Promise<boolean> {
    setBusy(true);
    try {
      const body: TodayBlockingUpdate = { slots };
      const updated = await api<TodayBlocking>(todayPath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setToday(updated);
      toast.success(message);
      onChanged();
      return true;
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : apiMessage(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function resetToDefault() {
    if (!window.confirm('Đặt lại Blocking hôm nay theo lịch mặc định?')) return;
    setBusy(true);
    try {
      const updated = await api<TodayBlocking>(todayPath, { method: 'DELETE' });
      setToday(updated);
      setEditing(null);
      setAddingDraft(null);
      toast.success('Đã đặt lại theo lịch mặc định.');
      onChanged();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : apiMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function startEditCell(index: number, field: CellField) {
    if (!canWrite || busy || !today) return;
    const slot = today.slots[index];
    if (!slot) return;
    committingRef.current = false;
    const initial = field === 'startMinute'
      ? formatBlockingTime(slot.startMinute)
      : field === 'endMinute'
        ? formatBlockingTime(slot.endMinute)
        : field === 'blockId'
          ? slot.blockId
          : (slot.note ?? '');
    setEditing({ index, field });
    setDraftValue(initial);
  }

  function cancelEdit() {
    committingRef.current = false;
    setEditing(null);
    setDraftValue('');
  }

  async function commitCellEdit(overrideValue?: string) {
    if (!editing || !today || busy || committingRef.current) return;
    committingRef.current = true;

    const currentSlot = today.slots[editing.index];
    if (!currentSlot) {
      cancelEdit();
      return;
    }

    const nextRaw = overrideValue !== undefined ? overrideValue : draftValue;
    const currentDraft = toDraft(currentSlot);
    const normalizedNext = editing.field === 'note' ? nextRaw.trim() : nextRaw.trim();
    const normalizedPrev = editing.field === 'note' ? currentDraft.note.trim() : currentDraft[editing.field];

    if (normalizedNext === normalizedPrev) {
      cancelEdit();
      return;
    }

    const nextDrafts = today.slots.map((slot, index) => (
      index === editing.index
        ? { ...toDraft(slot), [editing.field]: normalizedNext }
        : toDraft(slot)
    ));

    const parsed = parseDrafts(nextDrafts);
    if ('error' in parsed) {
      toast.error(parsed.error);
      committingRef.current = false;
      return;
    }

    const ok = await saveSlots(parsed.slots, 'Đã cập nhật Blocking hôm nay.');
    if (ok) {
      cancelEdit();
    } else {
      committingRef.current = false;
    }
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitCellEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelEdit();
    }
  }

  async function handleDeleteSlot(index: number) {
    if (!canWrite || busy || !today) return;
    const remaining = today.slots.filter((_, position) => position !== index);
    await saveSlots(remaining, 'Đã xóa khung giờ khỏi Blocking hôm nay.');
  }

  async function handleAddSlot() {
    if (!canWrite || busy || !today || !addingDraft) return;
    const nextDrafts = [...today.slots.map(toDraft), addingDraft];
    const parsed = parseDrafts(nextDrafts);
    if ('error' in parsed) {
      toast.error(parsed.error);
      return;
    }
    const ok = await saveSlots(parsed.slots, 'Đã thêm khung giờ vào Blocking hôm nay.');
    if (ok) setAddingDraft(null);
  }

  const page = useTablePage(today?.slots ?? [], { resetKey: today?.date, pending: busy || !!editing || !!addingDraft, label: 'khung giờ' });

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {today && (
          <p className="text-sm text-slate-600">
            <strong className="text-slate-900">{blockingWeekdayLabels[today.weekday]}, {today.date}</strong>
            {today.customized ? ' · Đã tùy chỉnh riêng cho hôm nay' : ' · Theo lịch mặc định'}
          </p>
        )}
        {canWrite && today && (
          <div className="flex flex-wrap items-center gap-2">
            {!addingDraft && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="min-h-8 px-2.5 text-xs"
                onClick={() => {
                  cancelEdit();
                  setAddingDraft({ startMinute: '', endMinute: '', blockId: blocks[0]?.id ?? '', note: '' });
                }}
              >
                <Plus size={14} aria-hidden="true" /> Thêm khung giờ
              </Button>
            )}
            {today.customized && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                className="min-h-8 px-2.5 text-xs"
                onClick={() => void resetToDefault()}
              >
                <RotateCcw size={14} aria-hidden="true" /> Dùng lịch mặc định
              </Button>
            )}
          </div>
        )}
      </div>

      {canWrite && (
        <p className="text-xs text-slate-500">
          Nhấp đúp vào bất kỳ ô dữ liệu nào (Bắt đầu, Kết thúc, Khối, Ghi chú) để chỉnh sửa trực tiếp cho hôm nay.
        </p>
      )}

      {busy && !today && <p className="text-sm text-slate-600">Đang tải dữ liệu block…</p>}

      {today && (
        <div className="paged-table-box">
          <div className="paged-table-scroll">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th scope="col" className="w-28 px-3 py-2">Bắt đầu</th>
                <th scope="col" className="w-28 px-3 py-2">Kết thúc</th>
                <th scope="col" className="w-56 px-3 py-2">Khối</th>
                <th scope="col" className="px-3 py-2">Ghi chú</th>
                {canWrite && <th scope="col" className="w-16 px-2 py-2 text-center">Xóa</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {today.slots.length === 0 && !addingDraft && (
                <tr>
                  <td colSpan={canWrite ? 5 : 4} className="px-3 py-6 text-center text-sm text-slate-500">
                    Hôm nay chưa có block nào.
                  </td>
                </tr>
              )}

              {page.rows.map((slot, rowIndex) => {
                const index = page.offset + rowIndex;
                const block = blockById.get(slot.blockId);
                const isEditingStart = editing?.index === index && editing.field === 'startMinute';
                const isEditingEnd = editing?.index === index && editing.field === 'endMinute';
                const isEditingBlock = editing?.index === index && editing.field === 'blockId';
                const isEditingNote = editing?.index === index && editing.field === 'note';

                return (
                  <tr key={`${slot.startMinute}-${slot.endMinute}-${index}`} className="hover:bg-teal-50/30">
                    <td
                      onDoubleClick={() => startEditCell(index, 'startMinute')}
                      title={canWrite ? 'Nhấp đúp để sửa giờ bắt đầu' : undefined}
                      className={`px-3 py-2 tabular-nums text-slate-700 ${canWrite ? 'cursor-pointer hover:bg-teal-50/70' : ''}`}
                    >
                      {isEditingStart ? (
                        <input
                          autoFocus
                          disabled={busy}
                          value={draftValue}
                          placeholder="08:00"
                          inputMode="numeric"
                          aria-label={`Bắt đầu, dòng ${index + 1}`}
                          onChange={event => setDraftValue(event.target.value)}
                          onBlur={() => void commitCellEdit()}
                          onKeyDown={handleInputKeyDown}
                          className={cellInputClass}
                        />
                      ) : (
                        formatBlockingTime(slot.startMinute)
                      )}
                    </td>

                    <td
                      onDoubleClick={() => startEditCell(index, 'endMinute')}
                      title={canWrite ? 'Nhấp đúp để sửa giờ kết thúc' : undefined}
                      className={`px-3 py-2 tabular-nums text-slate-700 ${canWrite ? 'cursor-pointer hover:bg-teal-50/70' : ''}`}
                    >
                      {isEditingEnd ? (
                        <input
                          autoFocus
                          disabled={busy}
                          value={draftValue}
                          placeholder="09:00"
                          inputMode="numeric"
                          aria-label={`Kết thúc, dòng ${index + 1}`}
                          onChange={event => setDraftValue(event.target.value)}
                          onBlur={() => void commitCellEdit()}
                          onKeyDown={handleInputKeyDown}
                          className={cellInputClass}
                        />
                      ) : (
                        formatBlockingTime(slot.endMinute)
                      )}
                    </td>

                    <td
                      onDoubleClick={() => startEditCell(index, 'blockId')}
                      title={canWrite ? 'Nhấp đúp để đổi khối' : undefined}
                      className={`px-3 py-2 font-semibold text-slate-900 ${canWrite ? 'cursor-pointer hover:bg-teal-50/70' : ''}`}
                    >
                      {isEditingBlock ? (
                        <select
                          autoFocus
                          disabled={busy}
                          value={draftValue}
                          aria-label={`Khối, dòng ${index + 1}`}
                          onChange={event => {
                            const nextId = event.target.value;
                            setDraftValue(nextId);
                            void commitCellEdit(nextId);
                          }}
                          onBlur={() => cancelEdit()}
                          onKeyDown={event => {
                            if (event.key === 'Escape') {
                              event.preventDefault();
                              event.stopPropagation();
                              cancelEdit();
                            }
                          }}
                          className={cellInputClass}
                        >
                          <option value="">Chọn khối</option>
                          {blocks.map(option => (
                            <option key={option.id} value={option.id}>
                              {option.code} · {option.name}
                            </option>
                          ))}
                        </select>
                      ) : block ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-teal-900">
                            {block.code}
                          </span>
                          <span className="wrap-anywhere">{block.name}</span>
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>

                    <td
                      onDoubleClick={() => startEditCell(index, 'note')}
                      title={canWrite ? 'Nhấp đúp để sửa ghi chú' : undefined}
                      className={`px-3 py-2 text-slate-600 ${canWrite ? 'cursor-pointer hover:bg-teal-50/70' : ''}`}
                    >
                      {isEditingNote ? (
                        <input
                          autoFocus
                          disabled={busy}
                          value={draftValue}
                          placeholder="Nhập ghi chú…"
                          aria-label={`Ghi chú, dòng ${index + 1}`}
                          onChange={event => setDraftValue(event.target.value)}
                          onBlur={() => void commitCellEdit()}
                          onKeyDown={handleInputKeyDown}
                          className={cellInputClass}
                        />
                      ) : slot.note ? (
                        <span className="whitespace-pre-wrap wrap-anywhere">{slot.note}</span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>

                    {canWrite && (
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Xóa khung giờ dòng ${index + 1}`}
                          title="Xóa khung giờ"
                          onClick={() => void handleDeleteSlot(index)}
                          className="inline-grid size-8 cursor-pointer place-items-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}

              {canWrite && addingDraft && (
                <tr className="bg-teal-50/40">
                  <td className="px-2 py-2">
                    <input
                      autoFocus
                      disabled={busy}
                      value={addingDraft.startMinute}
                      placeholder="08:00"
                      inputMode="numeric"
                      aria-label="Giờ bắt đầu mới"
                      onChange={event => setAddingDraft(prev => prev && { ...prev, startMinute: event.target.value })}
                      className={cellInputClass}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      disabled={busy}
                      value={addingDraft.endMinute}
                      placeholder="09:00"
                      inputMode="numeric"
                      aria-label="Giờ kết thúc mới"
                      onChange={event => setAddingDraft(prev => prev && { ...prev, endMinute: event.target.value })}
                      className={cellInputClass}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={busy}
                      value={addingDraft.blockId}
                      aria-label="Chọn khối mới"
                      onChange={event => setAddingDraft(prev => prev && { ...prev, blockId: event.target.value })}
                      className={cellInputClass}
                    >
                      <option value="">Chọn khối</option>
                      {blocks.map(option => (
                        <option key={option.id} value={option.id}>
                          {option.code} · {option.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      disabled={busy}
                      value={addingDraft.note}
                      placeholder="Ghi chú"
                      aria-label="Ghi chú mới"
                      onChange={event => setAddingDraft(prev => prev && { ...prev, note: event.target.value })}
                      onKeyDown={event => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void handleAddSlot();
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          event.stopPropagation();
                          setAddingDraft(null);
                        }
                      }}
                      className={cellInputClass}
                    />
                  </td>
                  <td className="px-2 py-2 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Lưu khung giờ mới"
                        title="Lưu"
                        onClick={() => void handleAddSlot()}
                        className="grid size-7 cursor-pointer place-items-center rounded-md bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        <Check size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label="Hủy thêm khung giờ"
                        title="Hủy"
                        onClick={() => setAddingDraft(null)}
                        className="grid size-7 cursor-pointer place-items-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
          {page.footer}
        </div>
      )}
    </div>
  );
}
