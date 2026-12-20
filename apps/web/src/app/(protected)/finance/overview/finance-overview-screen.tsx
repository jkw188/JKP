'use client';

import { financeMonthSchema, type FinanceFund, type FinanceOverview } from '@jkp/contracts';
import { Plus, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { BudgetAllocationTable } from './budget-allocation-table';
import { ExpenseCategoriesPanel } from './expense-categories-panel';
import { FundFormRow, ReconciliationForm, TrackingForm, type SaveFinance } from './finance-forms';

const tabs = {
  overview: 'Tổng quan',
  budget: 'Ngân sách',
  expenseCategories: 'Danh mục khoản chi',
  funds: 'Quỹ',
  reconciliation: 'Đối chiếu số dư',
} as const;
type FinanceTab = keyof typeof tabs;
type OverviewResult = { key: string } & ({ data: FinanceOverview; error?: never } | { data?: never; error: string });
const formatVnd = new Intl.NumberFormat('vi-VN');
const formatSignedVnd = new Intl.NumberFormat('vi-VN', { signDisplay: 'exceptZero' });
const formatRatio = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 2 });

const statusLabels = {
  OVER_BUDGET: ['Vượt ngân sách', 'text-red-700'],
  USED_UP: ['Đã dùng hết', 'text-amber-800'],
  OVER_CONTRIBUTION: ['Góp vượt kế hoạch', 'text-amber-800'],
};

function money(value?: string | null) {
  return value == null ? '—' : `${formatVnd.format(BigInt(value))} ₫`;
}

function ratio(value: number | null) {
  return value == null ? '—' : formatRatio.format(value);
}

function displayDate(date: string) {
  return <time dateTime={date}>{date.split('-').reverse().join('/')}</time>;
}

function Metrics({ values }: { values: ReadonlyArray<readonly [string, ReactNode]> }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {values.map(([label, value]) => (
        <div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <dt className="text-sm text-slate-700">{label}</dt>
          <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BudgetTable({ data }: { data: FinanceOverview }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Ngân sách theo khoản mục</h2>
      {data.budget ? <Metrics values={[
        ['Lương kế hoạch', money(data.budget.plannedIncomeVnd)], ['Tổng phân bổ', money(data.budget.totalAllocatedVnd)],
        ['Chưa phân bổ', money(data.budget.unallocatedVnd)], ['Ngân sách còn lại', money(data.budget.remainingVnd)],
      ]} /> : <p className="text-sm text-slate-600">Chưa lập ngân sách tháng này.</p>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full whitespace-nowrap text-left text-sm" aria-label="Ngân sách theo khoản mục">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th scope="col" className="px-4 py-3">Khoản mục</th>
              {['Kế hoạch', 'Thực tế', 'Còn lại', 'Tỷ lệ lương'].map(label => <th key={label} scope="col" className="px-4 py-3 text-right">{label}</th>)}
              <th scope="col" className="px-4 py-3">Trạng thái</th>
            </tr>
          </thead>
          {(['EXPENSE', 'FUND'] as const).map(group => (
            <tbody key={group} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr><th scope="rowgroup" colSpan={6} className="bg-slate-50/70 px-4 py-2.5 text-xs font-semibold text-slate-700">{group === 'EXPENSE' ? 'Khoản chi' : 'Góp ròng vào quỹ'}</th></tr>
              {data.budgetItems.filter(item => item.group === group).map(item => (
                <tr key={item.categoryId}>
                  <th scope="row" className="px-4 py-3 font-medium">{item.label}</th>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.plannedVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.actualVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.remainingVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{ratio(item.incomeRatio)}</td>
                  <td className="px-4 py-3">{item.status ? <span className={`font-semibold ${statusLabels[item.status][1]}`}>{statusLabels[item.status][0]}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

function FundsPanel({ data, canWrite, saving, save }: { data: FinanceOverview; canWrite: boolean; saving: boolean; save: SaveFinance }) {
  const [editor, setEditor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const closeEditor = () => setEditor(null);
  const actionsDisabled = saving || editor !== null;

  function openEditor(id: string) {
    if (actionsDisabled) return;
    setError('');
    setEditor(id);
  }

  async function removeFund(fund: FinanceFund) {
    if (!window.confirm(`Xóa quỹ “${fund.label}”? Nếu quỹ còn tiền, toàn bộ số dư sẽ được rút về tiền ngoài quỹ.`)) return;
    setError('');
    await save(`/funds/${fund.categoryId}`, 'DELETE', undefined, `Đã xóa quỹ ${fund.label}.`, setError);
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Thiết lập theo dõi</h2>
          {canWrite && editor !== 'tracking' && <Button type="button" variant="outline" disabled={actionsDisabled}
            onClick={() => openEditor('tracking')}>{data.tracking ? 'Sửa thiết lập' : 'Thiết lập theo dõi'}</Button>}
        </div>
        {editor === 'tracking' ? <TrackingForm tracking={data.tracking} save={save} onCancel={closeEditor} /> : data.tracking ? <Metrics values={[
          ['Ngày bắt đầu theo dõi', displayDate(data.tracking.startDate)], ['Tiền ngoài quỹ đầu kỳ', money(data.tracking.outsideOpeningVnd)],
        ]} /> : <p className="text-sm text-slate-600">Chưa thiết lập ngày bắt đầu theo dõi.</p>}
      </section>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Số dư và mục tiêu quỹ</h2>
            {data.balances && data.funds.length > 0 && <p className="text-sm text-slate-600">Số dư chốt ngày {displayDate(data.periodEnd)}.</p>}
          </div>
          {canWrite && <Button type="button" disabled={actionsDisabled} onClick={() => openEditor('new')}>
            <Plus size={16} aria-hidden="true" /> Thêm quỹ
          </Button>}
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm" aria-label="Số dư và mục tiêu quỹ">
            <thead className="whitespace-nowrap border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className="px-3 py-3">Tên quỹ</th>
                {['Số dư đầu kỳ', 'Mục tiêu', 'Số dư', 'Còn thiếu', 'Tiến độ'].map(label =>
                  <th key={label} scope="col" className="px-3 py-3 text-right">{label}</th>)}
                {canWrite && <th scope="col" className="px-3 py-3 text-right">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {editor === 'new' && <FundFormRow key="new" save={save} onCancel={closeEditor} />}
              {data.funds.length === 0 && editor !== 'new' && (
                <tr><td colSpan={canWrite ? 7 : 6} className="px-3 py-5 text-center text-slate-600">Chưa có quỹ nào.</td></tr>
              )}
              {data.funds.map(fund => editor === fund.categoryId ? (
                <FundFormRow key={fund.categoryId} fund={fund} save={save} onCancel={closeEditor} />
              ) : (
                <tr key={fund.categoryId} onDoubleClick={canWrite ? () => openEditor(fund.categoryId) : undefined} className="hover:bg-slate-50">
                  <th scope="row" className="min-w-36 px-3 py-3 font-medium wrap-anywhere">{fund.label}</th>
                  {[fund.openingVnd, fund.targetVnd, fund.balanceVnd, fund.targetRemainingVnd].map((value, index) => (
                    <td key={index} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{money(value)}</td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{ratio(fund.progressRatio)}</td>
                  {canWrite && <td className="whitespace-nowrap px-3 py-2 text-right" onDoubleClick={event => event.stopPropagation()}>
                    <button type="button" disabled={actionsDisabled} aria-label={`Sửa quỹ ${fund.label}`} onClick={() => openEditor(fund.categoryId)}
                      className="min-h-9 rounded px-2 font-semibold text-teal-800 hover:underline disabled:opacity-50">Sửa</button>
                    <button type="button" disabled={actionsDisabled} aria-label={`Xóa quỹ ${fund.label}`} onClick={() => void removeFund(fund)}
                      className="min-h-9 rounded px-2 font-semibold text-red-700 hover:underline disabled:opacity-50">Xóa</button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function ReconciliationPanel({ data, today, canWrite, save }: { data: FinanceOverview; today: string; canWrite: boolean; save: SaveFinance }) {
  const snapshot = data.reconciliation;
  const difference = snapshot && BigInt(snapshot.differenceVnd);
  const differenceColor = difference === null || difference === 0n ? 'text-slate-600' : difference < 0n ? 'text-red-700' : 'text-green-700';
  const firstDay = `${data.month}-01`;
  const startDate = data.tracking?.startDate;
  const minDate = startDate && startDate > firstDay ? startDate : firstDay;
  const maxDate = today < data.periodEnd ? today : data.periodEnd;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">Đối chiếu số dư ngoài quỹ</h2>
      {snapshot ? <Metrics values={[
        ['Ngày đo', displayDate(snapshot.asOfDate)], ['Tiền ngoài quỹ theo sổ', money(snapshot.calculatedOutsideVnd)],
        ['Tiền ngoài quỹ thực tế', money(snapshot.actualOutsideVnd)],
        ['Chênh lệch', <span className={differenceColor}>{formatSignedVnd.format(BigInt(snapshot.differenceVnd))} ₫</span>],
      ]} /> : <p className="text-sm text-slate-600">Chưa nhập số dư thực tế tháng này.</p>}
      {canWrite && (snapshot || (startDate && minDate <= maxDate) ? <ReconciliationForm month={data.month} snapshot={snapshot} minDate={minDate} maxDate={maxDate} save={save} /> : (
        <p className="text-sm text-slate-600">{startDate ? 'Tháng này chưa có ngày đo hợp lệ.' : 'Thiết lập ngày bắt đầu theo dõi ở mục Quỹ để đối chiếu.'}</p>
      ))}
    </section>
  );
}

export function FinanceOverviewScreen({ today, canWrite }: { today: string; canWrite: boolean }) {
  const router = useRouter();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [tab, setTab] = useState<FinanceTab>('overview');
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<OverviewResult>();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const pendingSave = useRef(false);
  const validMonth = financeMonthSchema.safeParse(month).success;
  const key = `${month}#${revision}`;
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!validMonth) return;
    const controller = new AbortController();
    api<FinanceOverview>(`/finance/overview?month=${month}`, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ key, data });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      setResult({ key, error: apiMessage(error) });
    });
    return () => controller.abort();
  }, [key, month, router, validMonth]);

  const save: SaveFinance = async (path, method, body, message, onError) => {
    if (pendingSave.current) return;
    pendingSave.current = true;
    setSaving(true);
    setStatus('');
    try {
      await api(`/finance${path}`, body === undefined
        ? { method }
        : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      setStatus(message);
      setRevision(value => value + 1);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      onError(apiMessage(error), error instanceof ApiError ? error.field : undefined);
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  };

  const data = current?.data;
  const usesSingleMonth = tab === 'overview' || tab === 'funds' || tab === 'reconciliation';
  return (
    <section className="finance-overview-page workspace-page">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/finance/transactions" className="text-sm font-semibold text-teal-800 hover:underline">Nhật ký thu chi</Link>
      </header>
      <div className="flex flex-wrap items-end justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <nav aria-label="Mục tài chính" className="flex flex-wrap gap-1.5">
          {(Object.keys(tabs) as FinanceTab[]).map(item => (
            <Button key={item} className="min-h-9 px-3" variant={tab === item ? 'primary' : 'outline'}
              aria-pressed={item === tab} disabled={saving}
              onClick={() => { setTab(item); setStatus(''); }}>{tabs[item]}</Button>
          ))}
        </nav>
        <div className="flex flex-wrap items-end gap-2">
        {usesSingleMonth && (
          <label className="space-y-1.5 text-sm font-semibold">
            <span className="block">Tháng</span>
            <input type="month" required value={month} className="form-input" aria-invalid={!validMonth} disabled={saving}
              onChange={event => { setMonth(event.target.value); setStatus(''); }} />
          </label>
        )}
        <Button variant="outline" disabled={saving || (usesSingleMonth && !validMonth)} onClick={() => { setStatus(''); setRevision(value => value + 1); }}>
          <RefreshCw size={16} aria-hidden="true" /> Tải lại
        </Button>
        </div>
      </div>
      {status && <p role="status" className="text-sm font-medium text-teal-800">{status}</p>}
      {usesSingleMonth && !validMonth && <p role="alert" className="text-sm text-red-700">Chọn tháng hợp lệ để xem số liệu.</p>}
      {usesSingleMonth && validMonth && !current && <p role="status" className="text-sm text-slate-600">Đang tải số liệu…</p>}
      {usesSingleMonth && current?.error && <p role="alert" className="text-sm text-red-700">{current.error}</p>}
      {tab === 'budget' && (
        <div className="workspace-tabs" role="region" aria-label={tabs.budget}>
          <BudgetAllocationTable
            today={today}
            canWrite={canWrite}
            reloadToken={revision}
            onMutated={() => setRevision(value => value + 1)}
          />
        </div>
      )}
      {tab === 'expenseCategories' && (
        <div className="workspace-panel" role="region" aria-label={tabs.expenseCategories} tabIndex={0}>
          <ExpenseCategoriesPanel
            canWrite={canWrite}
            reloadToken={revision}
            onMutated={() => setRevision(value => value + 1)}
          />
        </div>
      )}
      {usesSingleMonth && data && <div key={`${key}:${tab}`} className="workspace-panel"
        role="region" aria-label={tabs[tab]} tabIndex={0}>
        {tab === 'overview' && <div className="space-y-5">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Thực tế tháng</h2>
            <Metrics values={[
              ['Thu', money(data.actuals.incomeVnd)], ['Chi', money(data.actuals.expenseVnd)], ['Góp ròng', money(data.actuals.fundNetVnd)],
            ]} />
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Số dư đến {displayDate(data.periodEnd)}</h2>
            {!data.balances && <p className="text-sm text-slate-600">{data.tracking ? 'Kỳ này nằm trước ngày bắt đầu theo dõi.' : 'Thiết lập ngày bắt đầu theo dõi ở mục Quỹ để xem số dư.'}</p>}
            <Metrics values={[
              ['Tiền ngoài quỹ', money(data.balances?.outsideVnd)], ['Tổng số dư quỹ', money(data.balances?.fundsVnd)], ['Tổng tài sản', money(data.balances?.totalAssetsVnd)],
            ]} />
          </section>
          <BudgetTable data={data} />
        </div>}
        {tab === 'funds' && <FundsPanel data={data} canWrite={canWrite} saving={saving} save={save} />}
        {tab === 'reconciliation' && <ReconciliationPanel data={data} today={today} canWrite={canWrite} save={save} />}
      </div>}
    </section>
  );
}
