'use client';

import {
  calendarDateFormatter, financeMonthSchema, financeTransactionTypeSchema,
  type FinanceCategoryList, type FinanceTransactionDto, type FinanceTransactionList, type FinanceTransactionType,
} from '@jkp/contracts';
import { Plus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ApiError, api, apiMessage } from '@/lib/api';
import { TransactionForm } from './transaction-form';
import { categoriesForType, transactionTypeLabels } from './transaction-options';

type LoadResult<T> = { key: string } & ({ data: T; error?: never } | { data?: never; error: string });
const formatVnd = new Intl.NumberFormat('vi-VN');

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
  const [editor, setEditor] = useState<{ today: string; transaction?: FinanceTransactionDto }>();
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
  const categoryNames = new Map(categories.map(category => [category.id, category.label]));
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

  function openEditor(transaction?: FinanceTransactionDto) {
    setStatus('');
    setActionError('');
    setEditor({ transaction, today: calendarDateFormatter(timeZone)(new Date()) });
  }

  function saved(transaction: FinanceTransactionDto) {
    setEditor(undefined);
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

  const actionsDisabled = !!editor || deleting || !categories.length;

  return (
    <section className="finance-transactions-page workspace-page">
      <header className="flex flex-wrap items-center justify-between gap-3">
        {canWrite && <Button disabled={actionsDisabled} onClick={() => openEditor()}><Plus size={18} aria-hidden="true" /> Thêm giao dịch</Button>}
      </header>

      {editor && (
        <WorkspaceDialog title={editor.transaction ? 'Sửa giao dịch' : 'Thêm giao dịch'} size="xl" onClose={() => setEditor(undefined)}>
          <TransactionForm today={editor.today} timeZone={timeZone} categories={categories} transaction={editor.transaction}
            onSave={saved} onCancel={() => setEditor(undefined)} onReload={reloadWithCategories} />
        </WorkspaceDialog>
      )}

      <div className="grid grid-cols-2 items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 lg:grid-cols-[1fr_1fr_1.5fr_auto]">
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
      {list?.data && (
        <>
          <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
            role="region" aria-label="Danh sách giao dịch" tabIndex={0}>
            {list.data.items.length === 0 ? (
              <p className="p-5 text-sm text-slate-600">{type || categoryId ? 'Không có giao dịch phù hợp.' : 'Tháng này chưa có giao dịch.'}</p>
            ) : (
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
                  {list.data.items.map(transaction => (
                    <tr key={transaction.id} className="align-top hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                        <time dateTime={transaction.transactionDate}>{transaction.transactionDate.split('-').reverse().join('/')}</time>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{transactionTypeLabels[transaction.type]}</td>
                      <td className="min-w-32 px-4 py-3">{categoryNames.get(transaction.categoryId) ?? '—'}</td>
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
                          <button type="button" disabled={actionsDisabled} onClick={() => openEditor(transaction)}
                            className="min-h-9 rounded px-2 font-semibold text-teal-800 hover:underline disabled:opacity-50">Sửa</button>
                          <button type="button" disabled={actionsDisabled} onClick={() => void remove(transaction)}
                            className="min-h-9 rounded px-2 font-semibold text-red-700 hover:underline disabled:opacity-50">Xóa</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {(cursor || list.data.nextCursor) && (
            <nav className="flex flex-wrap gap-2" aria-label="Phân trang giao dịch">
              {cursor && <Button variant="outline" onClick={() => setCursor('')}>Về trang đầu</Button>}
              {list.data.nextCursor && <Button variant="outline" onClick={() => setCursor(list.data?.nextCursor ?? '')}>Trang tiếp</Button>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
