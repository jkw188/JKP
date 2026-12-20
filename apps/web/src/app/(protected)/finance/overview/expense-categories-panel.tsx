'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import {
  financeExpenseCategoryCreateSchema,
  type FinanceExpenseCategories,
  type FinanceExpenseCategory,
} from '@jkp/contracts';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';

export function ExpenseCategoriesPanel({
  canWrite,
  reloadToken,
  onMutated,
}: {
  canWrite: boolean;
  reloadToken: number;
  onMutated: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<FinanceExpenseCategory[] | null>(null);
  const [localRevision, setLocalRevision] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [editor, setEditor] = useState<{ id: string | 'new'; label: string } | null>(null);
  const [fieldError, setFieldError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api<FinanceExpenseCategories>('/finance/expense-categories', { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) setItems(result.items);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return router.replace('/login');
        if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
        setError(apiMessage(err));
      });
    return () => controller.abort();
  }, [reloadToken, localRevision, router]);

  useEffect(() => {
    if (editor && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editor?.id]);

  const actionsDisabled = saving || editor !== null;

  const page = useTablePage(items ?? [], { pending: !!editor, label: 'khoản chi' });

  function openEditor(id: string | 'new', label = '') {
    if (!canWrite || actionsDisabled) return;
    setError('');
    setFieldError('');
    setStatus('');
    setEditor({ id, label });
  }

  function closeEditor() {
    if (saving) return;
    setEditor(null);
    setFieldError('');
  }

  async function saveEditor() {
    if (!editor || saving) return;
    const parsed = financeExpenseCategoryCreateSchema.safeParse({ label: editor.label });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Tên khoản chi không hợp lệ.');
      return;
    }

    setSaving(true);
    setFieldError('');
    setError('');
    try {
      const isNew = editor.id === 'new';
      await api(isNew ? '/finance/expense-categories' : `/finance/expense-categories/${editor.id}`, {
        method: isNew ? 'POST' : 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      setStatus(isNew ? `Đã thêm khoản chi ${parsed.data.label}.` : `Đã lưu khoản chi ${parsed.data.label}.`);
      setEditor(null);
      setLocalRevision(v => v + 1);
      onMutated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setFieldError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeCategory(item: FinanceExpenseCategory) {
    if (actionsDisabled) return;
    if (!window.confirm(`Xóa khoản chi “${item.label}”? Dữ liệu lịch sử đã ghi sẽ vẫn được giữ lại.`)) return;
    setSaving(true);
    setError('');
    setStatus('');
    try {
      await api(`/finance/expense-categories/${item.id}`, { method: 'DELETE' });
      setStatus(`Đã xóa khoản chi ${item.label}.`);
      setLocalRevision(v => v + 1);
      onMutated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeEditor();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      void saveEditor();
    }
  }

  return (
    <section className="card flex min-h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="section-title-accent">Danh mục khoản chi</h2>
          <p className="sr-only">
            {canWrite
              ? 'Đúp chuột vào ô tên khoản chi để sửa trực tiếp, hoặc bấm Thêm khoản chi.'
              : 'Danh sách các khoản chi của tài khoản.'}
          </p>
        </div>
        {canWrite && (
          <Button type="button" disabled={actionsDisabled} onClick={() => openEditor('new')}>
            <Plus size={16} aria-hidden="true" /> Thêm khoản chi
          </Button>
        )}
      </div>

      {status && <p role="status" className="text-sm font-medium text-teal-800">{status}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <div className="paged-table-scroll">
        <table className="d-table w-full text-left text-sm" aria-label="Danh mục khoản chi">
          <thead className="whitespace-nowrap border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th scope="col" className="w-16 px-4 py-3 text-center">STT</th>
              <th scope="col" className="px-4 py-3">Tên khoản chi</th>
              {canWrite && <th scope="col" className="w-40 px-4 py-3 text-right">Thao tác</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {editor?.id === 'new' && (
              <tr className="bg-teal-50/50">
                <td className="px-4 py-2 text-center text-slate-500">—</td>
                <td className="px-4 py-2">
                  <input
                    ref={inputRef}
                    aria-label="Tên khoản chi mới"
                    placeholder="Nhập tên khoản chi…"
                    maxLength={80}
                    value={editor.label}
                    disabled={saving}
                    onChange={e => setEditor(prev => prev && { ...prev, label: e.target.value })}
                    onKeyDown={handleKeyDown}
                    className="form-input h-9"
                  />
                  {fieldError && <p role="alert" className="mt-1 text-xs text-red-700">{fieldError}</p>}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <div className="flex justify-end gap-2">
                    <Button type="button" className="min-h-9 px-3" disabled={saving} onClick={() => void saveEditor()}>
                      {saving ? 'Đang lưu…' : 'Lưu'}
                    </Button>
                    <Button type="button" variant="outline" className="min-h-9 px-3" disabled={saving} onClick={closeEditor}>
                      Hủy
                    </Button>
                  </div>
                </td>
              </tr>
            )}

            {items === null && (
              <tr>
                <td colSpan={canWrite ? 3 : 2} className="px-4 py-6 text-center text-slate-500">
                  Đang tải danh mục khoản chi…
                </td>
              </tr>
            )}

            {items !== null && items.length === 0 && editor?.id !== 'new' && (
              <tr
                onDoubleClick={canWrite ? () => openEditor('new') : undefined}
                className={canWrite ? 'cursor-pointer hover:bg-teal-50/40' : undefined}
              >
                <td colSpan={canWrite ? 3 : 2} className="px-4 py-8 text-center text-slate-600 select-none">
                  Chưa có khoản chi nào.
                  {canWrite && (
                    <span className="mt-1 block text-xs text-slate-500">
                      Bấm “Thêm khoản chi” hoặc đúp chuột vào đây để thêm mới.
                    </span>
                  )}
                </td>
              </tr>
            )}

            {page.rows.map((item, index) => {
              const isEditing = editor?.id === item.id;
              return isEditing ? (
                <tr key={item.id} className="bg-teal-50/50">
                  <td className="px-4 py-2 text-center tabular-nums text-slate-600">{page.offset + index + 1}</td>
                  <td className="px-4 py-2">
                    <input
                      ref={inputRef}
                      aria-label={`Sửa tên khoản chi ${item.label}`}
                      maxLength={80}
                      value={editor.label}
                      disabled={saving}
                      onChange={e => setEditor(prev => prev && { ...prev, label: e.target.value })}
                      onKeyDown={handleKeyDown}
                      className="form-input h-9"
                    />
                    {fieldError && <p role="alert" className="mt-1 text-xs text-red-700">{fieldError}</p>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <Button type="button" className="min-h-9 px-3" disabled={saving} onClick={() => void saveEditor()}>
                        {saving ? 'Đang lưu…' : 'Lưu'}
                      </Button>
                      <Button type="button" variant="outline" className="min-h-9 px-3" disabled={saving} onClick={closeEditor}>
                        Hủy
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr
                  key={item.id}
                  onDoubleClick={canWrite ? () => openEditor(item.id, item.label) : undefined}
                  className="hover:bg-slate-50"
                >
                  <td className="px-4 py-3 text-center tabular-nums text-slate-600">{page.offset + index + 1}</td>
                  <th
                    scope="row"
                    className={`px-4 py-3 font-medium wrap-anywhere ${canWrite ? 'cursor-cell' : ''}`}
                    title={canWrite ? 'Đúp chuột để sửa tên khoản chi' : undefined}
                  >
                    {item.label}
                  </th>
                  {canWrite && (
                    <td
                      className="whitespace-nowrap px-4 py-2 text-right"
                      onDoubleClick={event => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={actionsDisabled}
                        aria-label={`Sửa khoản chi ${item.label}`}
                        onClick={() => openEditor(item.id, item.label)}
                        className="row-action mr-1 disabled:opacity-50"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        disabled={actionsDisabled}
                        aria-label={`Xóa khoản chi ${item.label}`}
                        onClick={() => void removeCategory(item)}
                        className="row-action btn-danger disabled:opacity-50"
                      >
                        Xóa
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {items && page.footer}
    </section>
  );
}
