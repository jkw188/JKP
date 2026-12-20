'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { FinanceOverview, FinanceTransactionList } from '@jkp/contracts';

const compactVnd = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fullVnd = new Intl.NumberFormat('vi-VN');

function toNum(value?: string | null): number {
  if (!value) return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function fmtCompact(value?: string | null): string {
  if (value == null) return '—';
  return `${shortAmount(toNum(value))} ₫`;
}

function fmtFull(value?: string | null): string {
  if (value == null) return '—';
  return `${fullVnd.format(BigInt(value))} ₫`;
}

function shortAmount(value: number) {
  const unit = Math.abs(value) >= 1e9 ? 1e9 : Math.abs(value) >= 1e6 ? 1e6 : Math.abs(value) >= 1000 ? 1000 : 1;
  return compactVnd.format(value / unit) + (unit === 1e9 ? 'B' : unit === 1e6 ? 'M' : unit === 1000 ? 'k' : '');
}

const palette = ['#54d7ff', '#a1ecff', '#228bf0', '#495779'];
const flowLabels = ['Thu', 'Góp', 'Chi'];
type Flow = { month: string; values: number[] };
type Spend = { date: string; value: number };

function shift(iso: string, months: number, days: number) {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function expenses(end: string, signal: AbortSignal): Promise<Spend[]> {
  const dates = Array.from({ length: 30 }, (_, index) => shift(end, 0, index - 29));
  const totals = new Map<string, number>();
  const months = new Set(dates.map(date => date.slice(0, 7)));
  await Promise.all(Array.from(months, async month => {
    const query = new URLSearchParams({ month, type: 'EXPENSE' });
    while (!signal.aborted) {
      const page = await api<FinanceTransactionList>(`/finance/transactions?${query}`, { signal });
      for (const item of page.items) {
        const date = item.transactionDate;
        totals.set(date, (totals.get(date) ?? 0) + toNum(item.amountVnd));
      }
      if (!page.nextCursor) break;
      query.set('cursor', page.nextCursor);
    }
  }));
  return dates.map(date => ({ date, value: totals.get(date) ?? 0 }));
}

function SpendingChart({ days }: { days: Spend[] }) {
  const max = Math.max(...days.map(day => day.value), 1);
  const average = days.reduce((sum, day) => sum + day.value, 0) / days.length;
  const peak = days.findIndex(day => day.value === max);
  const x = (index: number) => 40 + 370 * index / (days.length - 1);
  const y = (value: number) => 119 - value * 88 / max;
  const points = days.map(({ value }, index) => {
    if (!index) return `M40 ${y(value)}`;
    const mid = (x(index - 1) + x(index)) / 2;
    return `C${mid} ${y(days[index - 1].value)} ${mid} ${y(value)} ${x(index)} ${y(value)}`;
  }).join(' ');
  const date = (index: number) => days[index].date.slice(5).split('-').reverse().join('/');
  const callout = Math.max(88, Math.min(368, x(peak)));
  return (
    <>
      <div className="section-head">
        <h2 className="section-title-accent">Chi tiêu 30 ngày gần đây</h2>
        <span className="badge badge-cyan badge-mono">TB {shortAmount(average)}/ngày</span>
      </div>
      <svg viewBox="0 0 425 148" className="h-[148px] w-full" role="img" aria-label="Chi tiêu từng ngày">
        <defs>
          <linearGradient id="spend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#54d7ff" stopOpacity=".36" />
            <stop offset="1" stopColor="#54d7ff" stopOpacity=".02" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map(i => (
          <g key={i} transform={`translate(0 ${y(i * max / 3)})`}>
            <line x1="40" x2="410" stroke="#465471" strokeDasharray="3 4" />
            <text x="31" y="3" textAnchor="end">{max === 1 && !average && i ? '' : shortAmount(i * max / 3)}</text>
          </g>
        ))}
        <path d={points + ' L410 119 H40 Z'} fill="url(#spend-fill)" />
        <path d={points} fill="none" stroke="#54d7ff" strokeWidth="2.4" />
        {days.map((day, i) => (
          <g key={day.date}>
            {i % 9 === 0 && <text x={x(i)} y="139" textAnchor="middle">{date(i)}</text>}
            <circle cx={x(i)} cy={y(day.value)} r={i === peak ? 4 : 6}
              fill={i === peak ? '#54d7ff' : 'transparent'} stroke={i === peak ? 'white' : 'none'}>
              <title>{date(i)} · {fmtFull(String(day.value))}</title>
            </circle>
          </g>
        ))}
        {peak >= 0 && <g transform={`translate(${callout} 0)`}>
          <rect x="-55" width="110" height="21" fill="#101c30" rx="4" />
          <text y="14" textAnchor="middle" fill="#a1ecff">{date(peak)} · {fmtFull(String(max))}</text>
        </g>}
      </svg>
    </>
  );
}

function SalaryChart({ data }: { data: FinanceOverview }) {
  const items = data.budgetItems.map(item => ({ label: item.label, amount: toNum(item.plannedVnd) }))
    .filter(item => item.amount > 0).sort((a, b) => b.amount - a.amount);
  const remaining = toNum(data.budget?.unallocatedVnd);
  if (remaining > 0) items.push({ label: 'Chưa phân bổ', amount: remaining });
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const slices = items.length > 4 ? [...items.slice(0, 3), {
    label: 'Khác', amount: items.slice(3).reduce((sum, item) => sum + item.amount, 0),
  }] : items;
  return (
    <div className="card flex flex-col lg:col-span-3">
      <h2 className="section-title-accent">Phân bổ lương</h2>
      <div className="flex flex-1 items-center justify-center gap-4">
        <svg viewBox="0 0 110 110" className="size-[110px] shrink-0 -rotate-90" role="img" aria-label="Tỷ lệ phân bổ lương">
          <circle cx="55" cy="55" r="40" stroke="#242b44" fill="none" strokeWidth="16" />
          {slices.map(({ label, amount }, i) => (
            <circle key={i} cx="55" cy="55" r="40" stroke={palette[i]} fill="none" strokeWidth="16" pathLength="100"
              strokeDasharray={`${100 * amount / total} 100`}
              strokeDashoffset={-100 * slices.slice(0, i).reduce((sum, item) => sum + item.amount, 0) / total}>
              <title>{label} · {fmtFull(String(amount))}</title>
            </circle>
          ))}
        </svg>
        <div className="min-w-0 space-y-1.5 text-[11.5px] font-semibold">
          {!total && <span className="text-[#99a8c6]">Chưa phân bổ</span>}
          {slices.map(({ label, amount }, i) => (
            <div key={i} className="flex items-center gap-1">
              <i className="size-2 shrink-0 rounded-[2px]" style={{ background: palette[i] }} />
              <span className="truncate" title={label}>{label}</span> {Math.round(100 * amount / total)}%
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CashFlow({ months }: { months: Flow[] }) {
  const values = months.flatMap(month => month.values);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const scale = 105 / Math.max(1, max - min);
  const zero = 15 + max * scale;
  return (
    <>
      <div className="section-head">
        <h2 className="section-title-accent">Dòng tiền 6 tháng</h2>
        <div className="flex gap-2 text-[10.5px] text-[#99a8c6]">
          {flowLabels.map((label, i) => <span key={label} className="flex items-center gap-1">
            <i className="size-2 rounded-[2px]" style={{ background: palette[i] }} />{label}
          </span>)}
        </div>
      </div>
      <svg viewBox="0 0 330 148" className="h-[148px] w-full" role="img" aria-label="Thu nhập, góp ròng vào quỹ và chi tiêu trong 6 tháng">
        <line x2="330" y1={zero} y2={zero} stroke="#465471" />
        {months.map(({ month, values }, i) => (
          <g key={month} transform={`translate(${i * 55 + 14} 0)`}>
            {values.map((value, j) => (
              <rect key={j} x={j * 9} y={zero - Math.max(0, value) * scale}
                width="7" height={Math.abs(value) * scale} rx="3.5" fill={palette[j]}>
                <title>{month} · {flowLabels[j]} · {fmtFull(String(value))}</title>
              </rect>
            ))}
            <text x="12" y="139" textAnchor="middle">T{Number(month.slice(-2))}</text>
          </g>
        ))}
      </svg>
    </>
  );
}

export function FinanceFintechDashboard({ data, today }: { data: FinanceOverview; today: string }) {
  const [days, setDays] = useState<Spend[] | null>();
  const [months, setMonths] = useState<Flow[] | null>();
  const end = today.startsWith(data.month) ? today : data.periodEnd;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    expenses(end, signal).then(result => { if (!signal.aborted) setDays(result); })
      .catch(() => { if (!signal.aborted) setDays(null); });
    Promise.all(Array.from({ length: 6 }, async (_, index) => {
      const month = shift(data.month + '-01', index - 5, 0).slice(0, 7);
      const { actuals } = index === 5 ? data : await api<FinanceOverview>(`/finance/overview?month=${month}`, { signal });
      return { month, values: [actuals.incomeVnd, actuals.fundNetVnd, actuals.expenseVnd].map(toNum) };
    })).then(result => { if (!signal.aborted) setMonths(result); })
      .catch(() => { if (!signal.aborted) setMonths(null); });
    return () => controller.abort();
  }, [data, end]);

  const previous = months?.[4];
  const incomeChange = previous?.values[0]
    ? `${((toNum(data.actuals.incomeVnd) / previous.values[0] - 1) * 100).toFixed(1)}% so với T${Number(previous.month.slice(-2))}`
    : fmtFull(data.actuals.incomeVnd);
  const plannedExpense = data.budgetItems.filter(item => item.group === 'EXPENSE').reduce((sum, item) => sum + toNum(item.plannedVnd), 0);
  const plannedFund = data.budgetItems.filter(item => item.group === 'FUND').reduce((sum, item) => sum + toNum(item.plannedVnd), 0);
  const usedBudgetPct = plannedExpense ? Math.round(100 * toNum(data.actuals.expenseVnd) / plannedExpense) : null;
  return (
    <>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card">
          <div className="text-[11px] font-medium text-[#99a8c6]">Thu thực tế tháng</div>
          <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[#2ecc8f]">
            {fmtCompact(data.actuals.incomeVnd)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#99a8c6]">{incomeChange}</div>
        </div>

        <div className="card">
          <div className="text-[11px] font-medium text-[#99a8c6]">Chi thực tế tháng</div>
          <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[#e76f78]">
            {fmtCompact(data.actuals.expenseVnd)}
          </div>
          <div className="mt-1 text-[11px] text-[#99a8c6]">
            {usedBudgetPct !== null ? `Đã dùng ${usedBudgetPct}% ngân sách chi` : fmtFull(data.actuals.expenseVnd)}
          </div>
        </div>

        <div className="card">
          <div className="text-[11px] font-medium text-[#99a8c6]">Góp ròng vào quỹ</div>
          <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[#64c5eb]">
            {fmtCompact(data.actuals.fundNetVnd)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#99a8c6]">{plannedFund > 0 ? `Kế hoạch ${fmtCompact(String(plannedFund))}` : fmtFull(data.actuals.fundNetVnd)}</div>
        </div>

        <div className="card">
          <div className="text-[11px] font-medium text-[#99a8c6]">Tổng tài sản tích lũy</div>
          <div className="mt-1 font-mono text-[20px] font-bold tabular-nums text-[#f1f5fb]">
            {fmtCompact(data.balances?.totalAssetsVnd)}
          </div>
          <div className="mt-1 text-[11px] text-[#99a8c6]">
            {data.balances
              ? `Quỹ ${fmtCompact(data.balances.fundsVnd)} · Ngoài quỹ ${fmtCompact(data.balances.outsideVnd)}`
              : 'Chưa thiết lập ngày theo dõi'}
          </div>
        </div>
      </div>
      <div className="finance-charts grid gap-3 lg:grid-cols-12">
        <div className="card lg:col-span-5">
          {days ? <SpendingChart days={days} /> : days === null ? 'Không tải được chi tiêu 30 ngày.' : 'Đang tải chi tiêu…'}
        </div>
        <SalaryChart data={data} />
        <div className="card lg:col-span-4">
          {months ? <CashFlow months={months} /> : months === null ? 'Không tải được dòng tiền.' : 'Đang tải dòng tiền…'}
        </div>
      </div>
    </>
  );
}
