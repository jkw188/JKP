'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { financeMonthSchema, type FinanceFund, type FinanceOverview } from '@jkp/contracts';
import { Plus, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { BudgetAllocationTable } from './budget-allocation-table';
import { ExpenseCategoriesPanel } from './expense-categories-panel';
import { FinanceFintechDashboard } from './finance-charts';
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
    <dl className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
      {values.map(([label, value]) => (
        <div key={label} className="kpi-box min-w-0">
          <dt className="kpi-lbl">{label}</dt>
          <dd className="kpi-val break-words text-base!">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function BudgetTable({ data }: { data: FinanceOverview }) {
  const items = (['EXPENSE', 'FUND'] as const).flatMap(group => data.budgetItems.filter(item => item.group === group));
  const page = useTablePage(items, { resetKey: data.periodEnd, label: 'khoản mục' });
  return (
    <section className="card flex min-h-[230px] flex-1 flex-col">
      <div className="section-head">
        <h2 className="section-title-accent">Ngân sách theo khoản mục</h2>
        <span className="text-[11.5px] text-[#99a8c6]">
          {data.budget ? <>Lương kế hoạch: <strong className="font-mono text-white">{money(data.budget.plannedIncomeVnd)}</strong></> : 'Chưa lập ngân sách tháng này.'}
        </span>
      </div>
      <div className="paged-table-scroll">
        <table className="d-table w-full whitespace-nowrap text-left text-sm" aria-label="Ngân sách theo khoản mục">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th scope="col" className="px-4 py-3">Khoản mục</th>
              {['Kế hoạch', 'Thực tế', 'Còn lại', 'Tỷ lệ lương'].map(label => <th key={label} scope="col" className="px-4 py-3 text-right">{label}</th>)}
              <th scope="col" className="px-4 py-3">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
              {page.rows.map(item => (
                <tr key={item.categoryId}>
                  <th scope="row" className="px-4 py-3 font-medium">{item.label}</th>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.plannedVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.actualVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{money(item.remainingVnd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{ratio(item.incomeRatio)}</td>
                  <td className="px-4 py-3">{item.status ? <span className={`badge ${item.status === 'OVER_BUDGET' ? 'badge-danger' : item.status === 'USED_UP' ? 'badge-warn' : 'badge-cyan'}`}>{statusLabels[item.status][0]}</span> : item.plannedVnd != null ? <span className="badge badge-ok">Trong hạn mức</span> : '—'}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {page.footer}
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

  const page = useTablePage(data.funds, { pending: !!editor, label: 'quỹ' });

  async function removeFund(fund: FinanceFund) {
    if (!window.confirm(`Xóa quỹ “${fund.label}”? Nếu quỹ còn tiền, toàn bộ số dư sẽ được rút về tiền ngoài quỹ.`)) return;
    setError('');
    await save(`/funds/${fund.categoryId}`, 'DELETE', undefined, `Đã xóa quỹ ${fund.label}.`, setError);
  }

  return (
    <div className="card flex min-h-full flex-col gap-3">
      <details open={!data.tracking || editor === 'tracking'}>
        <summary className="cursor-pointer text-xs text-[#a2b0cc]">Thiết lập theo dõi</summary>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {canWrite && editor !== 'tracking' && <Button type="button" variant="outline" disabled={actionsDisabled}
            onClick={() => openEditor('tracking')}>{data.tracking ? 'Sửa thiết lập' : 'Thiết lập theo dõi'}</Button>}
        </div>
        {editor === 'tracking' ? <TrackingForm tracking={data.tracking} save={save} onCancel={closeEditor} /> : data.tracking ? <Metrics values={[
          ['Ngày bắt đầu theo dõi', displayDate(data.tracking.startDate)], ['Tiền ngoài quỹ đầu kỳ', money(data.tracking.outsideOpeningVnd)],
        ]} /> : <p className="text-sm text-slate-600">Chưa thiết lập ngày bắt đầu theo dõi.</p>}
      </details>
      <section className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title-accent">Số dư và mục tiêu quỹ</h2>
            {data.balances && data.funds.length > 0 && <p className="text-sm text-slate-600">Số dư chốt ngày {displayDate(data.periodEnd)}.</p>}
          </div>
          {canWrite && <Button type="button" disabled={actionsDisabled} onClick={() => openEditor('new')}>
            <Plus size={16} aria-hidden="true" /> Thêm quỹ
          </Button>}
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="paged-table-scroll">
          <table className="d-table w-full text-left text-sm" aria-label="Số dư và mục tiêu quỹ">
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
              {page.rows.map(fund => editor === fund.categoryId ? (
                <FundFormRow key={fund.categoryId} fund={fund} save={save} onCancel={closeEditor} />
              ) : (
                <tr key={fund.categoryId} onDoubleClick={canWrite ? () => openEditor(fund.categoryId) : undefined} className="hover:bg-slate-50">
                  <th scope="row" className="min-w-36 px-3 py-3 font-medium wrap-anywhere">{fund.label}</th>
                  {[fund.openingVnd, fund.targetVnd, fund.balanceVnd, fund.targetRemainingVnd].map((value, index) => (
                    <td key={index} className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{money(value)}</td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums"><span className="badge badge-cyan badge-mono">{ratio(fund.progressRatio)}</span></td>
                  {canWrite && <td className="whitespace-nowrap px-3 py-2 text-right" onDoubleClick={event => event.stopPropagation()}>
                    <button type="button" disabled={actionsDisabled} aria-label={`Sửa quỹ ${fund.label}`} onClick={() => openEditor(fund.categoryId)}
                      className="row-action mr-1 disabled:opacity-50">Sửa</button>
                    <button type="button" disabled={actionsDisabled} aria-label={`Xóa quỹ ${fund.label}`} onClick={() => void removeFund(fund)}
                      className="row-action btn-danger disabled:opacity-50">Xóa</button>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {page.footer}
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
    <section className="card min-h-full space-y-3">
      <h2 className="section-title-accent">Đối chiếu số dư ngoài quỹ</h2>
      {snapshot ? <Metrics values={[
        ['Ngày đo', displayDate(snapshot.asOfDate)], ['Tiền ngoài quỹ theo sổ', money(snapshot.calculatedOutsideVnd)],
        ['Tiền ngoài quỹ thực tế', money(snapshot.actualOutsideVnd)],
        ['Chênh lệch', <span className={differenceColor}>{formatSignedVnd.format(BigInt(snapshot.differenceVnd))} ₫</span>],
      ]} /> : <p className="text-sm text-slate-600">Chưa nhập số dư thực tế tháng này.</p>}
      {canWrite && (snapshot || (startDate && minDate <= maxDate) ? <details open={!snapshot}><summary className="btn-slate h-8 cursor-pointer px-3 text-xs">Nhập số dư thực tế</summary><ReconciliationForm month={data.month} snapshot={snapshot} minDate={minDate} maxDate={maxDate} save={save} /></details> : (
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
      <div className="toolbar-bar">
        <nav
          aria-label="Mục tài chính"
          className="seg-tabs"
        >
          {(Object.keys(tabs) as FinanceTab[]).map(item => (
            <button
              key={item}
              type="button"
              aria-pressed={item === tab}
              disabled={saving}
              onClick={() => { setTab(item); setStatus(''); }}
              className={item === tab ? 'seg-btn active' : 'seg-btn'}
            >
              {tabs[item]}
            </button>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {usesSingleMonth && (
            <input
              type="month"
              required
              aria-label="Tháng"
              value={month}
              className="form-input"
              aria-invalid={!validMonth}
              disabled={saving}
              onChange={event => { setMonth(event.target.value); setStatus(''); }}
            />
          )}
          <Button
            variant="outline"
            className="min-h-8 px-2.5"
            title="Tải lại"
            disabled={saving || (usesSingleMonth && !validMonth)}
            onClick={() => { setStatus(''); setRevision(value => value + 1); }}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </Button>
          <Link href="/finance/transactions" className="btn-cyan h-8 px-3 text-xs">
            Nhật ký thu chi
          </Link>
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
        {tab === 'overview' && <div className="flex min-h-full flex-col gap-3">
          <FinanceFintechDashboard data={data} today={today} />
          <BudgetTable data={data} />
        </div>}
        {tab === 'funds' && <FundsPanel data={data} canWrite={canWrite} saving={saving} save={save} />}
        {tab === 'reconciliation' && <ReconciliationPanel data={data} today={today} canWrite={canWrite} save={save} />}
      </div>}
    </section>
  );
}
