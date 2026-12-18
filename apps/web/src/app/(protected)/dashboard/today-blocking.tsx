'use client';

import type { Block, BlockingTime, TodayBlocking, TodayBlockingUpdate } from '@jkp/contracts';
import { blockingImportTimeSchema } from '@jkp/contracts';
import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { blockCatalogPath, blockingWeekdayLabels, clockTimeInputSchema, formatBlockingTime } from '@/lib/blocking';

const todayPath = '/blocking/today';
const inputStyle = 'min-h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100';

type Draft = { startMinute: string; endMinute: string; blockId: string; note: string };

function toDraft(slot: BlockingTime): Draft {
  return {
    startMinute: formatBlockingTime(slot.startMinute), endMinute: formatBlockingTime(slot.endMinute),
    blockId: slot.blockId, note: slot.note ?? '',
  };
}

function parseDrafts(drafts: Draft[]): { slots: BlockingTime[] } | { error: string } {
  const slots: BlockingTime[] = [];
  for (const [index, draft] of drafts.entries()) {
    const start = clockTimeInputSchema.safeParse(draft.startMinute);
    const end = clockTimeInputSchema.safeParse(draft.endMinute);
    if (!start.success || !end.success) return { error: `Dòng ${index + 1}: nhập giờ theo dạng HH:mm.` };
    if (!draft.blockId) return { error: `Dòng ${index + 1}: chọn khối.` };
    const parsed = blockingImportTimeSchema.safeParse({
      startMinute: start.data, endMinute: end.data, blockCode: 'X', note: draft.note || undefined,
    });
    if (!parsed.success) return { error: `Dòng ${index + 1}: ${parsed.error.issues[0].message}` };
    slots.push({
      startMinute: start.data, endMinute: end.data, blockId: draft.blockId,
      ...(draft.note ? { note: draft.note } : {}),
    });
  }
  return { slots };
}

export function TodayBlockingPanel({ canWrite, onChanged }: { canWrite: boolean; onChanged: () => void }) {
  const [today, setToday] = useState<TodayBlocking>();
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true);
    setError('');
    try {
      const [current, catalog] = await Promise.all([
        api<TodayBlocking>(todayPath, { signal }), api<Block[]>(blockCatalogPath, { signal }),
      ]);
      if (signal?.aborted) return;
      setToday(current);
      setBlocks(catalog);
    } catch (failure) {
      if (!signal?.aborted) setError(apiMessage(failure));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  const names = new Map(blocks.map(block => [block.id, block.name]));

  async function mutate(request: () => Promise<TodayBlocking>, message: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setToday(await request());
      setDrafts(undefined);
      setNotice(message);
      onChanged();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : apiMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!drafts) return;
    const result = parseDrafts(drafts);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    const body: TodayBlockingUpdate = { slots: result.slots };
    void mutate(() => api<TodayBlocking>(todayPath, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }), 'Đã lưu Blocking hôm nay. Lịch mặc định không thay đổi.');
  }

  function update(index: number, patch: Partial<Draft>) {
    setDrafts(previous => previous?.map((draft, position) => position === index ? { ...draft, ...patch } : draft));
  }

  return (
    <div className="space-y-3" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        {today && <p className="text-sm text-slate-600">
          {blockingWeekdayLabels[today.weekday]}, {today.date}
          {today.customized ? ' · Đã tùy chỉnh riêng cho hôm nay' : ' · Theo lịch mặc định'}
        </p>}
        {canWrite && today && !drafts && <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" disabled={busy}
            onClick={() => { setNotice(''); setError(''); setDrafts(today.slots.map(toDraft)); }}>
            <Pencil size={16} aria-hidden="true" /> Tùy chỉnh hôm nay
          </Button>
          {today.customized && <Button type="button" variant="outline" disabled={busy}
            onClick={() => {
              if (window.confirm('Đặt lại Blocking hôm nay theo lịch mặc định?')) {
                void mutate(() => api<TodayBlocking>(todayPath, { method: 'DELETE' }), 'Đã đặt lại theo lịch mặc định.');
              }
            }}>
            <RotateCcw size={16} aria-hidden="true" /> Dùng lịch mặc định
          </Button>}
        </div>}
      </div>
      {busy && !today && <p className="text-sm text-slate-600">Đang tải block…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
      {today && !drafts && (today.slots.length ? (
        <ul className="divide-y divide-slate-100">
          {today.slots.map(slot => (
            <li key={slot.startMinute} className="grid gap-1 py-3 first:pt-0 sm:grid-cols-[8rem_1fr]">
              <span className="text-sm tabular-nums text-slate-600">
                {formatBlockingTime(slot.startMinute)}–{formatBlockingTime(slot.endMinute)}
              </span>
              <div className="min-w-0">
                <p className="wrap-anywhere text-sm font-semibold">{names.get(slot.blockId) ?? '—'}</p>
                {slot.note && <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-600">{slot.note}</p>}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">Hôm nay chưa có block.</p>)}
      {drafts && (
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); save(); }}>
          <p className="text-sm text-slate-600">Chỉ thay đổi Blocking của hôm nay, không đổi lịch mặc định.</p>
          {drafts.map((draft, index) => (
            <div key={index} className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[6rem_6rem_1fr_1fr_auto]">
              <input className={inputStyle} value={draft.startMinute} placeholder="08:00" inputMode="numeric"
                aria-label={`Bắt đầu, dòng ${index + 1}`} onChange={event => update(index, { startMinute: event.target.value })} />
              <input className={inputStyle} value={draft.endMinute} placeholder="09:00" inputMode="numeric"
                aria-label={`Kết thúc, dòng ${index + 1}`} onChange={event => update(index, { endMinute: event.target.value })} />
              <select className={inputStyle} value={draft.blockId} aria-label={`Khối, dòng ${index + 1}`}
                onChange={event => update(index, { blockId: event.target.value })}>
                <option value="">Chọn khối</option>
                {blocks.map(block => <option key={block.id} value={block.id}>{block.code} · {block.name}</option>)}
              </select>
              <input className={inputStyle} value={draft.note} placeholder="Ghi chú"
                aria-label={`Ghi chú, dòng ${index + 1}`} onChange={event => update(index, { note: event.target.value })} />
              <button type="button" aria-label={`Xóa dòng ${index + 1}`} title="Xóa khung giờ"
                className="grid size-9 place-items-center rounded-md text-slate-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => setDrafts(previous => previous?.filter((_, position) => position !== index))}>
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy}
              onClick={() => setDrafts(previous => [...(previous ?? []), { startMinute: '', endMinute: '', blockId: '', note: '' }])}>
              <Plus size={16} aria-hidden="true" /> Thêm khung giờ
            </Button>
            <Button type="submit" disabled={busy}>Lưu</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setDrafts(undefined); setError(''); }}>Hủy</Button>
          </div>
        </form>
      )}
    </div>
  );
}
