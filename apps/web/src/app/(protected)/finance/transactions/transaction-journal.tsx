'use client';

import {
  calendarDateFormatter, financeMonthSchema, financeTransactionTypeSchema,
  type FinanceCategoryList, type FinanceTransactionDto, type FinanceTransactionList, type FinanceTransactionType,
} from '@jkp/contracts';
import { Plus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ApiError, api, apiMessage } from '@/lib/api';
import { TransactionCreateRow } from './transaction-create-row';
import { TransactionForm } from './transaction-form';
import { categoriesForType, transactionTypeLabels } from './transaction-options';

type LoadResult<T> = { key: string } & ({ data: T; error?: never } | { data?: never; error: string });
type CreateState = {
  today: string;
  defaultType?: FinanceTransactionType;
  defaultCategoryId?: string;
  focusSignal: number;
};

const formatVnd = new Intl.NumberFormat('vi-VN');

function isEmptyContentTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-empty-space="true"]')) return true;
  return !target.closest(
    'button, a, input, select, textarea, label, summary, details, thead, nav, [data-filter-bar], [data-transaction-row], [data-inline-create], [role="alert"], [role="status"]',
  );
}

export function TransactionJournal({ today, timeZone, canWrite }: { today: string; timeZone: string; canWrite: boolean }) {
  const router = useRouter();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [type, setType] = useState<FinanceTransactionType | ''>('');
  const [categoryId, setCategoryId] = useState('');
  const [cursor, setCursor] = useState('');
  const [revision, setRevision] = useState(0);
  const [categoryRevision, setCategoryRevision] = useState(0);
  const [listResult, setListResult] = useState<LoadResult<FinanceTransactionList>>();
  const [categoryError, setCategoryError] = useState('');
  const [categories, setCategories] = useState<FinanceCategoryList['items']>([]);
  const [creating, setCreating] = useState<CreateState>();
  const [editing, setEditing] = useState<{ today: string; transaction: FinanceTransactionDto }>();
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState('');
  const [status, setStatus] = useState('');
  const validMonth = financeMonthSchema.safeParse(month).success;
  const query = new URLSearchParams({ month });
  if (type) query.set('type', type);
  if (categoryId) query.set('categoryId', categoryId);
  if (cursor) query.set('cursor', cursor);
  const listPath = `/finance/transactions?${query}`;
  const listKey = `${listPath}#${revision}`;
  const list = listResult?.key === listKey ? listResult : undefined;
  const displayData = list?.data ?? (creating ? listResult?.data : undefined);
  const categoriesById = new Map(categories.map(category => [category.id, category]));
  const activeCategories = useMemo(() => categories.filter(category => !category.archived), [categories]);
  const filterCategories = categoriesForType(categories, type || undefined);

  useEffect(() => {
    if (!validMonth) return;
    const controller = new AbortController();
    api<FinanceTransactionList>(listPath, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setListResult({ key: listKey, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      setListResult({ key: listKey, error: apiMessage(error) });
    });
    return () => controller.abort();
  }, [listPath, listKey, validMonth, router]);

  useEffect(() => {
    const controller = new AbortController();
    api<FinanceCategoryList>('/finance/categories', { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setCategories(data.items);
      setCategoryId(current => data.items.some(item => item.id === current) ? current : '');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      setCategoryError(apiMessage(error));
    });
    return () => controller.abort();
  }, [categoryRevision, router]);

  function reload() {
    setCursor('');
    setRevision(value => value + 1);
  }

  function reloadWithCategories(reviewMonth?: string) {
    if (reviewMonth && financeMonthSchema.safeParse(reviewMonth).success) {
      setMonth(reviewMonth);
      setType('');
      setCategoryId('');
    }
    reload();
    setCategoryError('');
    setCategoryRevision(value => value + 1);
  }

  const canCreate = canWrite && !editing && !deleting && activeCategories.length > 0 && validMonth && Boolean(displayData);

  const startCreate = useCallback(() => {
    if (!canCreate) return;
    setStatus('');
    setActionError('');
    setCreating(current => {
      if (current) return { ...current, focusSignal: current.focusSignal + 1 };
      const selectedCategory = categoryId ? activeCategories.find(item => item.id === categoryId) : undefined;
      const defaultType: FinanceTransactionType | undefined = type
        || (selectedCategory?.group === 'INCOME' ? 'INCOME'
          : selectedCategory?.group === 'EXPENSE' ? 'EXPENSE'
          : undefined);
      const defaultCategoryId = defaultType && selectedCategory && categoriesForType([selectedCategory], defaultType).length > 0
        ? selectedCategory.id
        : '';
      return {
        today: calendarDateFormatter(timeZone)(new Date()),
        defaultType,
        defaultCategoryId,
        focusSignal: 0,
      };
    });
  }, [canCreate, type, categoryId, activeCategories, timeZone]);

  useEffect(() => {
    if (!canWrite) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || !event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) return;
      if (event.key.toLowerCase() !== 'n') return;
      if (document.querySelector('dialog[open]')) return;
      if (!canCreate) return;
      event.preventDefault();
      startCreate();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canWrite, canCreate, startCreate]);

  function openEditDialog(transaction: FinanceTransactionDto) {
    setStatus('');
    setActionError('');
    setCreating(undefined);
    setEditing({ transaction, today: calendarDateFormatter(timeZone)(new Date()) });
  }

  function saved(transaction: FinanceTransactionDto) {
    setCreating(undefined);
    setEditing(undefined);
    setMonth(transaction.transactionDate.slice(0, 7));
    if (type && type !== transaction.type) setType('');
    if (categoryId && categoryId !== transaction.categoryId) setCategoryId('');
    setStatus(transaction.deletedAt ? 'Giao dịch của lần gửi này đã được xóa.' : 'Đã lưu giao dịch.');
    reload();
  }

  async function remove(transaction: FinanceTransactionDto) {
    if (!window.confirm('Xóa giao dịch này khỏi sổ thu chi?')) return;
    setDeleting(true);
    setActionError('');
    setStatus('');
    try {
      await api<void>(`/finance/transactions/${transaction.id}`, { method: 'DELETE' });
      setStatus('Đã xóa giao dịch.');
      reload();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      setActionError(apiMessage(error));
      if (error instanceof ApiError && error.status === 404) reload();
    } finally {
      setDeleting(false);
    }
  }

  function handleEmptyDoubleClick(event: MouseEvent<HTMLElement>) {
    if (!canCreate || creating) return;
    if (!isEmptyContentTarget(event.target)) return;
    window.getSelection()?.removeAllRanges();
    startCreate();
  }

  const actionsDisabled = Boolean(creating || editing || deleting || !categories.length);
  const canEmptyDoubleClick = canCreate && !creating;

  return (
    <section className="finance-transactions-page workspace-page" onDoubleClick={handleEmptyDoubleClick}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        {canWrite && (
          <Button disabled={actionsDisabled || !validMonth || !displayData} aria-keyshortcuts="Control+N" onClick={() => startCreate()}>
            <Plus size={18} aria-hidden="true" /> Thêm giao dịch
            <kbd aria-hidden="true" className="ml-1 hidden rounded border border-white/25 bg-white/15 px-1.5 py-0.5 text-[11px] font-normal sm:inline">
              Ctrl + N
            </kbd>
          </Button>
        )}
      </header>

      {editing && (
        <WorkspaceDialog title="Sửa giao dịch" size="xl" onClose={() => setEditing(undefined)}>
          <TransactionForm today={editing.today} timeZone={timeZone} categories={activeCategories} transaction={editing.transaction}
            onSave={saved} onCancel={() => setEditing(undefined)} onReload={reloadWithCategories} />
        </WorkspaceDialog>
      )}

      <div data-filter-bar="true" className="grid grid-cols-2 items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 lg:grid-cols-[1fr_1fr_1.5fr_auto]">
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Tháng</span>
          <input type="month" required value={month} className="form-input" aria-invalid={!validMonth}
            onChange={event => { setMonth(event.target.value); setCursor(''); }} />
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Loại</span>
          <select value={type} className="form-input font-normal" onChange={event => {
            const nextType = event.target.value as FinanceTransactionType | '';
            setType(nextType);
            if (!categoriesForType(categories, nextType || undefined).some(category => category.id === categoryId)) setCategoryId('');
            setCursor('');
          }}>
            <option value="">Tất cả loại</option>
            {financeTransactionTypeSchema.options.map(value => <option key={value} value={value}>{transactionTypeLabels[value]}</option>)}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-semibold">
          <span className="block">Khoản mục lọc</span>
          <select value={categoryId} disabled={!categories.length} className="form-input font-normal"
            onChange={event => { setCategoryId(event.target.value); setCursor(''); }}>
            <option value="">Tất cả khoản mục</option>
            {filterCategories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
          </select>
        </label>
        <Button variant="outline" onClick={() => reloadWithCategories()}><RefreshCw size={16} aria-hidden="true" /> Tải lại</Button>
      </div>

      {status && <p role="status" className="text-sm font-medium text-teal-800">{status}</p>}
      {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      {categoryError && <p role="alert" className="text-sm text-red-700">Không tải được danh mục. {categoryError}</p>}
      {!validMonth && <p role="alert" className="text-sm text-red-700">Chọn tháng hợp lệ để xem giao dịch.</p>}
      {validMonth && !list && <p role="status" className="text-sm text-slate-600">Đang tải giao dịch…</p>}
      {list?.error && <p role="alert" className="text-sm text-red-700">{list.error}</p>}
      {validMonth && displayData && (
        <>
          <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
            role="region" aria-label="Danh sách giao dịch" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3">Ngày</th>
                  <th scope="col" className="px-4 py-3">Loại</th>
                  <th scope="col" className="px-4 py-3">Khoản mục</th>
                  <th scope="col" className="px-4 py-3 text-right">Số tiền</th>
                  <th scope="col" className="px-4 py-3">Nội dung</th>
                  {canWrite && <th scope="col" className="px-4 py-3 text-right">Thao tác</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {creating && (
                  <TransactionCreateRow
                    today={creating.today}
                    timeZone={timeZone}
                    categories={activeCategories}
                    defaultType={creating.defaultType}
                    defaultCategoryId={creating.defaultCategoryId}
                    focusSignal={creating.focusSignal}
                    onSave={saved}
                    onCancel={() => setCreating(undefined)}
                    onReload={reloadWithCategories}
                  />
                )}
                {displayData.items.length === 0 && !creating && (
                  <tr data-empty-space="true" className={canEmptyDoubleClick ? 'cursor-pointer transition-colors hover:bg-teal-50/40' : undefined}>
                    <td colSpan={canWrite ? 6 : 5} className="px-4 py-8 text-center text-sm text-slate-600 select-none">
                      {type || categoryId ? 'Không có giao dịch phù hợp.' : 'Tháng này chưa có giao dịch.'}
                      {canEmptyDoubleClick && (
                        <span className="mt-1 block text-xs text-slate-500">
                          Nhấn đúp vào vùng trống hoặc bấm Ctrl + N để thêm giao dịch mới.
                        </span>
                      )}
                    </td>
                  </tr>
                )}
                {displayData.items.map(transaction => (
                  <tr key={transaction.id} data-transaction-row="true" className="align-top hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      <time dateTime={transaction.transactionDate}>{transaction.transactionDate.split('-').reverse().join('/')}</time>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{transactionTypeLabels[transaction.type]}</td>
                    <td className="min-w-32 px-4 py-3">{categoriesById.get(transaction.categoryId)?.label ?? '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{formatVnd.format(BigInt(transaction.amountVnd))} ₫</td>
                    <td className="min-w-38 max-w-70 px-4 py-3 wrap-anywhere">
                      {transaction.description || '—'}
                      {transaction.note && (
                        <details className="mt-1 text-xs text-slate-600">
                          <summary className="cursor-pointer">Ghi chú</summary>
                          <p className="mt-1 whitespace-pre-wrap">{transaction.note}</p>
                        </details>
                      )}
                    </td>
                    {canWrite && (
                      <td className="whitespace-nowrap px-4 py-2 text-right">
                        {categoriesById.get(transaction.categoryId)?.archived ? (
                          <span className="text-slate-600">
                            {categoriesById.get(transaction.categoryId)?.group === 'FUND' ? 'Quỹ đã xóa' : 'Khoản chi đã xóa'}
                          </span>
                        ) : <>
                          <button type="button" disabled={actionsDisabled} onClick={() => openEditDialog(transaction)}
                            className="min-h-9 rounded px-2 font-semibold text-teal-800 hover:underline disabled:opacity-50">Sửa</button>
                          <button type="button" disabled={actionsDisabled} onClick={() => void remove(transaction)}
                            className="min-h-9 rounded px-2 font-semibold text-red-700 hover:underline disabled:opacity-50">Xóa</button>
                        </>}
                      </td>
                    )}
                  </tr>
                ))}
                {canEmptyDoubleClick && displayData.items.length > 0 && (
                  <tr data-empty-space="true" className="cursor-pointer transition-colors hover:bg-teal-50/40">
                    <td colSpan={6} className="h-12 px-4 py-3 text-center text-xs text-slate-400 select-none">
                      Nhấn đúp vào vùng trống hoặc bấm Ctrl + N để thêm giao dịch mới
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {(cursor || displayData.nextCursor) && (
            <nav className="flex flex-wrap gap-2" aria-label="Phân trang giao dịch">
              {cursor && <Button variant="outline" onClick={() => setCursor('')}>Về trang đầu</Button>}
              {displayData.nextCursor && <Button variant="outline" onClick={() => setCursor(displayData.nextCursor ?? '')}>Trang tiếp</Button>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
