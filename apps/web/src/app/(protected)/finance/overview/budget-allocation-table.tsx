'use client';

import {
  financeMonthSchema,
  financePlanVndSchema,
  type FinanceBudgetColumn,
  type FinanceBudgetList,
  type FinanceBudgetRow,
} from '@jkp/contracts';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';

const ROW_HEIGHT = 44;
const HEADER_FALLBACK_HEIGHT = 48;
const formatVnd = new Intl.NumberFormat('vi-VN');

function formatMonth(month: string) {
  const [year, m] = month.split('-');
  return `${m}/${year}`;
}

function money(value?: string | null) {
  return value == null ? '—' : `${formatVnd.format(BigInt(value))} ₫`;
}

function normalizeNumericInput(raw: string): string {
  const cleaned = raw.replace(/[\s.,₫]/g, '');
  if (cleaned === '') return '0';
  return cleaned.replace(/^0+(?=\d)/, '');
}

function nextMonthAfter(month: string) {
  const [y, m] = month.split('-').map(Number);
  const nextYear = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return `${String(nextYear).padStart(4, '0')}-${String(nextM).padStart(2, '0')}`;
}

function pageButtons(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

type EditingCell = {
  month: string;
  field: 'income' | string;
  draft: string;
  original: string;
};

type NewMonthDraft = {
  month: string;
  income: string;
  allocations: Record<string, string>;
};

export function BudgetAllocationTable({
  today,
  canWrite,
  reloadToken,
  onMutated,
}: {
  today: string;
  canWrite: boolean;
  reloadToken: number;
  onMutated: () => void;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const theadRef = useRef<HTMLTableSectionElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelBlurRef = useRef(false);

  const [pageSize, setPageSize] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [localRevision, setLocalRevision] = useState(0);
  const [data, setData] = useState<FinanceBudgetList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [savingMonth, setSavingMonth] = useState<string | null>(null);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [newRow, setNewRow] = useState<NewMonthDraft | null>(null);
  const [newRowError, setNewRowError] = useState('');

  const computePageSize = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const available = container.clientHeight;
    if (available <= 0) return;
    const headerHeight = theadRef.current?.getBoundingClientRect().height || HEADER_FALLBACK_HEIGHT;
    const usable = available - headerHeight - 2;
    const rows = Math.max(1, Math.min(100, Math.floor(usable / ROW_HEIGHT)));
    setPageSize(prev => (prev === rows ? prev : rows));
  }, []);

  useLayoutEffect(() => {
    computePageSize();
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      computePageSize();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [computePageSize]);

  useEffect(() => {
    if (pageSize === null) return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api<FinanceBudgetList>(`/finance/budgets?page=${page}&pageSize=${pageSize}`, {
      signal: controller.signal,
    })
      .then(result => {
        if (controller.signal.aborted) return;
        setData(result);
        if (result.page !== page) setPage(result.page);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return router.replace('/login');
        if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
        setError(apiMessage(err));
        setLoading(false);
      });
    return () => controller.abort();
  }, [page, pageSize, reloadToken, localRevision, router]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing?.month, editing?.field]);

  const expenseColumns = data?.expenseCategories ?? [];
  const fundColumns = data?.funds ?? [];
  const allColumns: FinanceBudgetColumn[] = useMemo(
    () => [...expenseColumns, ...fundColumns],
    [expenseColumns, fundColumns],
  );
  const editableFields = useMemo(
    () => ['income', ...allColumns.map(col => col.categoryId)],
    [allColumns],
  );

  function getRowMap(row: FinanceBudgetRow) {
    return new Map(row.allocations.map(a => [a.categoryId, a.plannedVnd]));
  }

  function startEditCell(row: FinanceBudgetRow, field: 'income' | string) {
    if (!canWrite || savingMonth || newRow) return;
    setError('');
    setStatus('');
    const map = getRowMap(row);
    const current = field === 'income'
      ? (row.plannedIncomeVnd ?? '0')
      : (map.get(field) ?? '0');
    cancelBlurRef.current = false;
    setEditing({ month: row.month, field, draft: current, original: current });
  }

  async function commitEdit(moveDirection?: 1 | -1) {
    if (!editing || !data) return;
    const { month, field, draft, original } = editing;
    const normalized = normalizeNumericInput(draft);
    const parsed = financePlanVndSchema.safeParse(normalized);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Số tiền không hợp lệ.');
      return;
    }

    const row = data.items.find(item => item.month === month);
    if (!row) {
      setEditing(null);
      return;
    }

    const nextFieldIndex = moveDirection
      ? editableFields.indexOf(field) + moveDirection
      : -1;
    const nextField =
      moveDirection && nextFieldIndex >= 0 && nextFieldIndex < editableFields.length
        ? editableFields[nextFieldIndex]
        : null;

    const alreadyPlanned = row.plannedIncomeVnd !== null;
    if (alreadyPlanned && normalized === original) {
      if (nextField) {
        startEditCell(row, nextField);
      } else {
        setEditing(null);
      }
      return;
    }

    const map = getRowMap(row);
    const nextIncome = field === 'income' ? normalized : (row.plannedIncomeVnd ?? '0');
    const allocations = allColumns.map(col => ({
      categoryId: col.categoryId,
      plannedVnd: col.categoryId === field ? normalized : (map.get(col.categoryId) ?? '0'),
    }));

    setSavingMonth(month);
    setError('');
    setEditing(null);
    try {
      await api(`/finance/budgets/${month}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plannedIncomeVnd: nextIncome, allocations }),
      });
      setStatus(`Đã lưu phân bổ tháng ${formatMonth(month)}.`);
      setLocalRevision(v => v + 1);
      onMutated();
      if (nextField) {
        const updatedAllocMap = new Map(allocations.map(a => [a.categoryId, a.plannedVnd]));
        const nextVal = nextField === 'income' ? nextIncome : (updatedAllocMap.get(nextField) ?? '0');
        cancelBlurRef.current = false;
        setEditing({ month, field: nextField, draft: nextVal, original: nextVal });
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSavingMonth(null);
    }
  }

  function handleCellKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelBlurRef.current = true;
      setEditing(null);
      setError('');
    } else if (event.key === 'Enter') {
      event.preventDefault();
      cancelBlurRef.current = true;
      void commitEdit();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      cancelBlurRef.current = true;
      void commitEdit(event.shiftKey ? -1 : 1);
    }
  }

  function openNewMonthRow() {
    if (!canWrite || savingMonth || editing) return;
    setError('');
    setNewRowError('');
    setStatus('');
    const latestMonth = data?.items[0]?.month;
    const defaultMonth = latestMonth ? nextMonthAfter(latestMonth) : today.slice(0, 7);
    const allocations: Record<string, string> = {};
    for (const col of allColumns) allocations[col.categoryId] = '0';
    setNewRow({ month: defaultMonth, income: '0', allocations });
  }

  async function saveNewMonthRow() {
    if (!newRow) return;
    setNewRowError('');
    if (!financeMonthSchema.safeParse(newRow.month).success) {
      setNewRowError('Chọn tháng hợp lệ (YYYY-MM).');
      return;
    }
    const incomeNorm = normalizeNumericInput(newRow.income);
    const incomeCheck = financePlanVndSchema.safeParse(incomeNorm);
    if (!incomeCheck.success) {
      setNewRowError(`Thu nhập: ${incomeCheck.error.issues[0]?.message}`);
      return;
    }
    const allocations: Array<{ categoryId: string; plannedVnd: string }> = [];
    for (const col of allColumns) {
      const val = normalizeNumericInput(newRow.allocations[col.categoryId] ?? '0');
      const check = financePlanVndSchema.safeParse(val);
      if (!check.success) {
        setNewRowError(`${col.label}: ${check.error.issues[0]?.message}`);
        return;
      }
      allocations.push({ categoryId: col.categoryId, plannedVnd: val });
    }

    setSavingMonth(newRow.month);
    try {
      await api(`/finance/budgets/${newRow.month}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plannedIncomeVnd: incomeNorm, allocations }),
      });
      setStatus(`Đã lưu phân bổ tháng ${formatMonth(newRow.month)}.`);
      setNewRow(null);
      setPage(1);
      setLocalRevision(v => v + 1);
      onMutated();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setNewRowError(apiMessage(err));
    } finally {
      setSavingMonth(null);
    }
  }

  function previewRowTotals(row: FinanceBudgetRow) {
    if (!editing || editing.month !== row.month) {
      return {
        plannedIncomeVnd: row.plannedIncomeVnd,
        totalAllocatedVnd: row.totalAllocatedVnd,
        unallocatedVnd: row.unallocatedVnd,
      };
    }
    const normalized = normalizeNumericInput(editing.draft);
    if (!financePlanVndSchema.safeParse(normalized).success) {
      return {
        plannedIncomeVnd: row.plannedIncomeVnd,
        totalAllocatedVnd: row.totalAllocatedVnd,
        unallocatedVnd: row.unallocatedVnd,
      };
    }
    const newVal = BigInt(normalized);
    const oldVal = BigInt(editing.original);
    const baseIncome = BigInt(row.plannedIncomeVnd ?? '0');
    const baseAllocated = BigInt(row.totalAllocatedVnd ?? '0');
    const nextIncome = editing.field === 'income' ? newVal : baseIncome;
    const nextAllocated = editing.field === 'income' ? baseAllocated : baseAllocated + (newVal - oldVal);
    return {
      plannedIncomeVnd: nextIncome.toString(),
      totalAllocatedVnd: nextAllocated.toString(),
      unallocatedVnd: (nextIncome - nextAllocated).toString(),
    };
  }

  function newRowTotals() {
    if (!newRow) return { total: '0', unallocated: '0' };
    const incNorm = normalizeNumericInput(newRow.income);
    const inc = financePlanVndSchema.safeParse(incNorm).success ? BigInt(incNorm) : 0n;
    let total = 0n;
    for (const col of allColumns) {
      const val = normalizeNumericInput(newRow.allocations[col.categoryId] ?? '0');
      if (financePlanVndSchema.safeParse(val).success) total += BigInt(val);
    }
    return { total: total.toString(), unallocated: (inc - total).toString() };
  }

  const totalCount = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? page;
  const effectivePageSize = data?.pageSize ?? pageSize ?? 1;
  const fromRow = totalCount === 0 ? 0 : (currentPage - 1) * effectivePageSize + 1;
  const toRow = Math.min(totalCount, currentPage * effectivePageSize);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Phân bổ thu nhập hàng tháng</h2>
          <p className="text-xs text-slate-600">
            {canWrite
              ? 'Đúp chuột vào ô Thu nhập, khoản chi hoặc quỹ để nhập số tiền phân bổ (Enter lưu, Tab sang ô kế tiếp, Esc hủy).'
              : 'Bảng phân bổ thu nhập theo khoản chi và quỹ hàng tháng.'}
          </p>
        </div>
        {canWrite && (
          <Button
            type="button"
            disabled={Boolean(savingMonth || newRow || editing)}
            onClick={openNewMonthRow}
          >
            <Plus size={16} aria-hidden="true" /> Thêm tháng
          </Button>
        )}
      </div>

      {status && <p role="status" className="shrink-0 text-sm font-medium text-teal-800">{status}</p>}
      {error && <p role="alert" className="shrink-0 text-sm text-red-700">{error}</p>}
      {newRowError && <p role="alert" className="shrink-0 text-sm text-red-700">{newRowError}</p>}

      <div
        ref={containerRef}
        role="region"
        aria-label="Bảng phân bổ thu nhập hàng tháng"
        tabIndex={0}
        className="min-h-[12rem] min-w-0 flex-1 overflow-auto rounded-xl border border-slate-200 bg-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700"
      >
        <table className="w-full border-collapse whitespace-nowrap text-left text-sm">
          <thead ref={theadRef} className="sticky top-0 z-20 border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr className="h-11">
              <th scope="col" className="sticky left-0 z-30 border-r border-slate-200 bg-slate-50 px-3 py-2 font-semibold">
                Tháng
              </th>
              <th scope="col" className="border-r border-slate-200 px-3 py-2 text-right font-semibold">
                Thu nhập
              </th>
              {expenseColumns.map(col => (
                <th key={col.categoryId} scope="col" className="px-3 py-2 text-right font-semibold">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-slate-500">Khoản chi</span>
                  <span>{col.label}</span>
                </th>
              ))}
              {fundColumns.map(col => (
                <th key={col.categoryId} scope="col" className="bg-teal-50/50 px-3 py-2 text-right font-semibold text-teal-950">
                  <span className="block text-[10px] font-medium uppercase tracking-wide text-teal-700">Quỹ</span>
                  <span>{col.label}</span>
                </th>
              ))}
              <th scope="col" className="border-l border-slate-200 bg-slate-100/70 px-3 py-2 text-right font-semibold">
                Tổng phân bổ
              </th>
              <th scope="col" className="bg-slate-100/70 px-3 py-2 text-right font-semibold">
                Chưa phân bổ
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {newRow && (() => {
              const totals = newRowTotals();
              const unalloc = BigInt(totals.unallocated);
              return (
                <tr
                  className="h-11 bg-teal-50/50"
                  onKeyDown={event => {
                    if (event.key === 'Escape' && !savingMonth) {
                      setNewRow(null);
                      setNewRowError('');
                    } else if (event.key === 'Enter' && !savingMonth) {
                      event.preventDefault();
                      void saveNewMonthRow();
                    }
                  }}
                >
                  <td className="sticky left-0 z-10 border-r border-slate-200 bg-teal-50 px-2 py-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="month"
                        aria-label="Tháng mới"
                        value={newRow.month}
                        disabled={Boolean(savingMonth)}
                        onChange={e => setNewRow(prev => prev && { ...prev, month: e.target.value })}
                        className="form-input h-8 w-36 px-2 py-1 text-xs"
                      />
                      <Button
                        type="button"
                        className="h-8 min-h-0 px-2 text-xs"
                        disabled={Boolean(savingMonth)}
                        onClick={() => void saveNewMonthRow()}
                      >
                        Lưu
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 min-h-0 px-2 text-xs"
                        disabled={Boolean(savingMonth)}
                        onClick={() => {
                          setNewRow(null);
                          setNewRowError('');
                        }}
                      >
                        Hủy
                      </Button>
                    </div>
                  </td>
                  <td className="border-r border-slate-200 px-2 py-1">
                    <input
                      inputMode="numeric"
                      aria-label="Thu nhập tháng mới"
                      value={newRow.income}
                      disabled={Boolean(savingMonth)}
                      onChange={e => setNewRow(prev => prev && { ...prev, income: e.target.value })}
                      className="form-input h-8 w-32 px-2 py-1 text-right text-xs tabular-nums"
                    />
                  </td>
                  {allColumns.map(col => (
                    <td key={col.categoryId} className="px-2 py-1">
                      <input
                        inputMode="numeric"
                        aria-label={`Phân bổ ${col.label}`}
                        value={newRow.allocations[col.categoryId] ?? '0'}
                        disabled={Boolean(savingMonth)}
                        onChange={e =>
                          setNewRow(prev =>
                            prev && {
                              ...prev,
                              allocations: { ...prev.allocations, [col.categoryId]: e.target.value },
                            },
                          )
                        }
                        className="form-input h-8 w-28 px-2 py-1 text-right text-xs tabular-nums"
                      />
                    </td>
                  ))}
                  <td className="border-l border-slate-200 px-3 py-2 text-right font-semibold tabular-nums">
                    {money(totals.total)}
                  </td>
                  <td className={`px-3 py-2 text-right font-semibold tabular-nums ${unalloc < 0n ? 'text-red-700' : 'text-teal-800'}`}>
                    {money(totals.unallocated)}
                  </td>
                </tr>
              );
            })()}

            {loading && !data && (
              <tr className="h-11">
                <td colSpan={4 + allColumns.length} className="px-4 py-6 text-center text-slate-500">
                  Đang tải bảng phân bổ…
                </td>
              </tr>
            )}

            {!loading && data && data.items.length === 0 && !newRow && (
              <tr className="h-11">
                <td colSpan={4 + allColumns.length} className="px-4 py-6 text-center text-slate-500">
                  Chưa có dữ liệu phân bổ tháng nào.
                </td>
              </tr>
            )}

            {data?.items.map(row => {
              const allocMap = getRowMap(row);
              const totals = previewRowTotals(row);
              const unallocNum = totals.unallocatedVnd != null ? BigInt(totals.unallocatedVnd) : null;
              const isRowSaving = savingMonth === row.month;
              const isEditingIncome = editing?.month === row.month && editing.field === 'income';

              return (
                <tr
                  key={row.month}
                  className={`h-11 ${isRowSaving ? 'opacity-60' : 'hover:bg-slate-50/80'}`}
                >
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2 font-semibold tabular-nums"
                  >
                    <time dateTime={row.month}>{formatMonth(row.month)}</time>
                  </th>

                  <td
                    onDoubleClick={canWrite ? () => startEditCell(row, 'income') : undefined}
                    className={`border-r border-slate-200 px-3 py-1 text-right tabular-nums ${canWrite ? 'cursor-cell hover:bg-teal-50/40' : ''}`}
                    title={canWrite ? 'Đúp chuột để sửa thu nhập' : undefined}
                  >
                    {isEditingIncome ? (
                      <input
                        ref={inputRef}
                        inputMode="numeric"
                        aria-label={`Thu nhập tháng ${formatMonth(row.month)}`}
                        value={editing.draft}
                        onChange={e => setEditing(prev => prev && { ...prev, draft: e.target.value })}
                        onKeyDown={handleCellKeyDown}
                        onBlur={() => {
                          if (!cancelBlurRef.current) void commitEdit();
                        }}
                        className="form-input h-8 w-32 px-2 py-1 text-right text-sm tabular-nums"
                      />
                    ) : (
                      <span className="font-medium">{money(row.plannedIncomeVnd)}</span>
                    )}
                  </td>

                  {allColumns.map(col => {
                    const isEditingCol = editing?.month === row.month && editing.field === col.categoryId;
                    const value = row.plannedIncomeVnd === null ? null : (allocMap.get(col.categoryId) ?? '0');
                    const isFund = col.group === 'FUND';
                    return (
                      <td
                        key={col.categoryId}
                        onDoubleClick={canWrite ? () => startEditCell(row, col.categoryId) : undefined}
                        className={`px-3 py-1 text-right tabular-nums ${isFund ? 'bg-teal-50/20' : ''} ${canWrite ? 'cursor-cell hover:bg-teal-50/50' : ''}`}
                        title={canWrite ? `Đúp chuột để sửa ${col.label}` : undefined}
                      >
                        {isEditingCol ? (
                          <input
                            ref={inputRef}
                            inputMode="numeric"
                            aria-label={`${col.label} tháng ${formatMonth(row.month)}`}
                            value={editing.draft}
                            onChange={e => setEditing(prev => prev && { ...prev, draft: e.target.value })}
                            onKeyDown={handleCellKeyDown}
                            onBlur={() => {
                              if (!cancelBlurRef.current) void commitEdit();
                            }}
                            className="form-input h-8 w-28 px-2 py-1 text-right text-sm tabular-nums"
                          />
                        ) : (
                          money(value)
                        )}
                      </td>
                    );
                  })}

                  <td className="border-l border-slate-200 bg-slate-50/60 px-3 py-2 text-right font-semibold tabular-nums">
                    {money(totals.totalAllocatedVnd)}
                  </td>
                  <td
                    className={`bg-slate-50/60 px-3 py-2 text-right font-semibold tabular-nums ${
                      unallocNum === null
                        ? 'text-slate-500'
                        : unallocNum < 0n
                          ? 'text-red-700'
                          : 'text-teal-800'
                    }`}
                  >
                    {money(totals.unallocatedVnd)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <nav
        aria-label="Phân trang bảng phân bổ"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
      >
        <p className="text-xs text-slate-600 tabular-nums">
          Hiển thị {fromRow}–{toRow} / {totalCount} tháng ({effectivePageSize} dòng/trang)
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="outline"
            className="min-h-8 px-2.5 text-xs"
            disabled={loading || currentPage <= 1 || Boolean(editing || newRow)}
            onClick={() => setPage(p => Math.max(1, p - 1))}
          >
            <ChevronLeft size={14} aria-hidden="true" /> Trước
          </Button>
          {pageButtons(currentPage, totalPages).map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-xs text-slate-400">…</span>
            ) : (
              <Button
                key={item}
                type="button"
                variant={item === currentPage ? 'primary' : 'outline'}
                className="min-h-8 min-w-8 px-2 text-xs tabular-nums"
                disabled={loading || Boolean(editing || newRow)}
                aria-current={item === currentPage ? 'page' : undefined}
                onClick={() => setPage(item)}
              >
                {item}
              </Button>
            ),
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-8 px-2.5 text-xs"
            disabled={loading || currentPage >= totalPages || Boolean(editing || newRow)}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
          >
            Sau <ChevronRight size={14} aria-hidden="true" />
          </Button>
        </div>
      </nav>
    </div>
  );
}
