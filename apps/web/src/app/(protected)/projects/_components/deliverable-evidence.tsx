'use client';

import type { EvidenceDto, EvidenceList } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage, readApiResponse } from '@/lib/api';
import { EvidenceForm, evidenceKindLabels } from './evidence-form';

type Editor = { mode: 'create'; kind: EvidenceDto['kind'] } | { mode: 'edit' | 'remove'; item: EvidenceDto };
const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export function DeliverableEvidence({ deliverableId, canWrite }: { deliverableId: string; canWrite: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState<EvidenceDto[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [removing, setRemoving] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);
  const editItem = editor?.mode === 'edit' ? editor.item : undefined;
  const formKind = editor?.mode === 'create' ? editor.kind : editItem?.kind;

  const onSessionError = useCallback((error: unknown) => {
    if (!(error instanceof ApiError)) return false;
    if (error.status === 401) router.replace('/login');
    else if (error.status === 403) router.replace('/access-denied');
    else return false;
    return true;
  }, [router]);

  function reload() {
    setLoading(true);
    setListError('');
    setRefresh(value => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ deliverableId });
    void api<EvidenceList>(`/evidence?${query}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setItems(result.items); })
      .catch(error => {
        if (!controller.signal.aborted && !onSessionError(error)) setListError(apiMessage(error));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [deliverableId, onSessionError, refresh]);

  function openEditor(next: Editor | null) {
    setActionError('');
    setStatus('');
    setEditor(next);
  }

  function onSaved(saved: EvidenceDto) {
    setItems(previous => {
      if (!previous.some(value => value.id === saved.id)) return [saved, ...previous];
      return previous.map(value => value.id === saved.id ? saved : value);
    });
    setEditor(null);
    setStatus(editItem ? 'Đã cập nhật minh chứng.' : 'Đã thêm minh chứng.');
    reload();
  }

  async function remove(item: EvidenceDto) {
    setRemoving(true);
    setActionError('');
    try {
      await api<void>(`/evidence/${item.id}`, { method: 'DELETE' });
      setItems(previous => previous.filter(value => value.id !== item.id));
      setEditor(null);
      setStatus('Đã gỡ minh chứng.');
      reload();
    } catch (error) {
      if (onSessionError(error)) return;
      setActionError(apiMessage(error));
      if (error instanceof ApiError && error.status === 404) {
        setEditor(null);
        reload();
      }
    } finally {
      setRemoving(false);
    }
  }

  async function download(item: Extract<EvidenceDto, { kind: 'FILE' }>) {
    setDownloading(item.id);
    setActionError('');
    try {
      const response = await fetch(`/api/evidence/${item.id}/content`, { cache: 'no-store' });
      if (!response.ok) await readApiResponse(response);
      const href = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = href;
      link.download = item.fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (error) {
      if (onSessionError(error)) return;
      setActionError(error instanceof ApiError && error.status === 503
        ? 'Kho minh chứng tạm thời không khả dụng. Vui lòng thử lại.' : apiMessage(error));
      if (error instanceof ApiError && error.status === 404) reload();
    } finally {
      setDownloading(null);
    }
  }

  return (
    <section id="evidence" aria-labelledby="evidence-heading" className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="evidence-heading" className="font-semibold">Minh chứng</h2>
        {canWrite && !editor && <Button type="button" onClick={() => openEditor({ mode: 'create', kind: 'FILE' })}>Thêm minh chứng</Button>}
      </div>
      {canWrite && formKind && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          {editItem && <h3 className="text-sm font-semibold">Sửa minh chứng</h3>}
          <EvidenceForm key={editItem?.id ?? formKind} item={editItem} kind={formKind} deliverableId={deliverableId}
            choices={!editItem && (
              <div role="group" aria-label="Loại minh chứng" className="flex flex-wrap gap-2">
                {(['FILE', 'LINK'] as const).map(kind => (
                  <Button key={kind} type="button" variant={formKind === kind ? 'primary' : 'outline'} aria-pressed={formKind === kind}
                    onClick={() => openEditor({ mode: 'create', kind })}>{kind === 'FILE' ? 'Tải tệp' : 'Gắn liên kết'}</Button>
                ))}
              </div>
            )}
            onSaved={onSaved} onCancel={() => openEditor(null)} onSessionError={onSessionError} onReload={reload} />
        </div>
      )}
      {canWrite && editor?.mode === 'remove' && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-labelledby="evidence-remove-heading" role="group">
          <h3 id="evidence-remove-heading" className="wrap-break-word text-sm font-semibold">Gỡ minh chứng “{editor.item.title}”?</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" disabled={removing} onClick={() => void remove(editor.item)}>{removing ? 'Đang gỡ…' : 'Xác nhận gỡ'}</Button>
            <Button type="button" disabled={removing} variant="outline" onClick={() => openEditor(null)}>Hủy</Button>
          </div>
        </div>
      )}
      {actionError && <p role="alert" className="mt-3 text-sm text-red-700">{actionError}</p>}
      {status && <p role="status" className="mt-3 text-sm text-green-700">{status}</p>}
      {loading && <p role="status" className="mt-3 text-sm text-slate-600">Đang tải danh sách minh chứng…</p>}
      {listError && (
        <div className="mt-3">
          <p role="alert" className="mb-2 text-sm text-red-700">{listError}</p>
          <Button type="button" variant="outline" onClick={reload}>Tải lại danh sách</Button>
        </div>
      )}
      {!items.length && !loading && !listError && <p className="mt-3 text-sm text-slate-600">Chưa có minh chứng.</p>}
      {items.length > 0 && (
        <ul className="mt-2 divide-y divide-slate-200">
          {items.map(item => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="wrap-break-word text-sm font-semibold">{item.title}</p>
                <p className="wrap-break-word text-sm text-slate-600">
                  {evidenceKindLabels[item.kind]} · {item.kind === 'LINK' ? new URL(item.url).hostname : item.fileName} ·{' '}
                  <time dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm font-semibold">
                {item.kind === 'LINK' ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">Mở liên kết</a>
                ) : (
                  <button type="button" disabled={downloading !== null} onClick={() => void download(item)}
                    className="text-blue-700 underline disabled:text-slate-500">
                    {downloading === item.id ? 'Đang tải xuống…' : 'Tải xuống'}
                  </button>
                )}
                {canWrite && !editor && (
                  <>
                    <button type="button" className="text-slate-700 underline" onClick={() => openEditor({ mode: 'edit', item })}>Sửa</button>
                    <button type="button" className="text-red-700 underline" onClick={() => openEditor({ mode: 'remove', item })}>Gỡ</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
