import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ActionReportCounts, ActionReportSummary, PeriodReportDto, ReportSection } from '@jkp/contracts';
import { statusLabels } from '@/lib/action-management';

const countLabels = {
  total: 'Tổng Action',
  newCount: statusLabels.NEW,
  partial: statusLabels.PARTIAL,
  finished: statusLabels.FINISHED,
  rest: statusLabels.REST,
  unrecorded: 'Chưa ghi',
  eligible: 'Đủ điều kiện',
  completionPercent: 'Tỷ lệ hoàn tất',
} satisfies Record<keyof ActionReportCounts, string>;

const countKeys = Object.keys(countLabels) as (keyof ActionReportCounts)[];
const percentFormat = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const sourceLinkClass = 'text-sm font-semibold text-teal-800 underline underline-offset-4';
const tableClass = 'w-full text-left text-sm [&_td]:px-3 [&_td]:py-2.5 [&_th]:px-3 [&_th]:py-2.5';

function displayCount(key: keyof ActionReportCounts, count: number | null) {
  if (count === null) return '—';
  return key === 'completionPercent' ? `${percentFormat.format(count)}%` : count;
}

function Metrics({ pairs }: { pairs: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {pairs.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <dt className="text-sm text-slate-600">{label}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SourceSection<T>({ title, source, children }: {
  title: string; source: ReportSection<T>; children: (data: T) => ReactNode;
}) {
  if (source.state === 'NOT_APPLICABLE') return null;
  return (
    <section aria-label={title} className="space-y-3 border-t border-slate-200 pt-4">
      <h4 className="font-semibold">{title}</h4>
      {source.state === 'OK' && children(source.data)}
      {source.state === 'UNAVAILABLE' && <p className="text-sm text-slate-600">Nguồn dữ liệu hiện không khả dụng.</p>}
      {source.state === 'ERROR' && <p role="alert" className="text-sm text-red-700">Không đọc được nguồn dữ liệu. Hãy làm mới báo cáo.</p>}
    </section>
  );
}

function ActionSummary({ summary }: { summary: ActionReportSummary }) {
  return (
    <>
      <Metrics pairs={countKeys.map(key => [countLabels[key], displayCount(key, summary[key])])} />
      {!summary.total && <p className="text-sm text-slate-600">Chưa có Action trong kỳ này.</p>}
      {summary.byField.length > 0 && (
        <div role="region" aria-label="Số liệu theo lĩnh vực" tabIndex={0}
          className="overflow-x-auto rounded-lg border border-slate-200">
          <table aria-label="Số liệu theo lĩnh vực" className={tableClass}>
            <thead className="bg-slate-50">
              <tr>
                <th scope="col">Lĩnh vực</th>
                {countKeys.map(key => <th key={key} scope="col" className="min-w-20">{countLabels[key]}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summary.byField.map(field => (
                <tr key={field.fieldId}>
                  <th scope="row" className="min-w-28 font-medium wrap-anywhere">{field.fieldName}</th>
                  {countKeys.map(key => <td key={key} className="tabular-nums">{displayCount(key, field[key])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {summary.fieldReviews.length > 0 && (
        <div>
          <h5 className="mb-2 text-sm font-semibold">Theo dõi tổng hợp lĩnh vực</h5>
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {summary.fieldReviews.map(row => (
              <li key={row.itemId} className="flex flex-wrap justify-between gap-2 px-3 py-2.5 text-sm">
                <span className="wrap-anywhere">{row.fieldName} · {row.name}</span>
                <span className="font-medium">{row.status ? (statusLabels[row.status] ?? row.status) : 'Chưa ghi'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

export function ReportSections({ report }: { report: PeriodReportDto }) {
  const { period, actionSummary, actionLogs, quarterProducts } = report;
  return (
    <>
      <SourceSection title="Hiệu suất Action" source={actionSummary}>{summary => (
        <>
          <ActionSummary summary={summary} />
          <Link href={`/plan-tracking?type=${period.periodType}&periodId=${period.id}`} className={sourceLinkClass}>
            Mở kỳ trong Plan Tracking
          </Link>
        </>
      )}</SourceSection>
      <SourceSection title="Action Log" source={actionLogs}>{logs => (
        <>
          <Metrics pairs={[[ 'Lượt ghi', logs.logCount], ['Action có log', logs.actionsWithLogs]]} />
          {!logs.logCount && <p className="text-sm text-slate-600">Chưa có Action Log trong kỳ này.</p>}
          <Link href={`/action-logs?from=${period.startDate}&to=${period.endDate}`} prefetch={false} className={sourceLinkClass}>
            Xem Action Log trong kỳ
          </Link>
        </>
      )}</SourceSection>
      <SourceSection title="Sản phẩm quý" source={quarterProducts}>{products => (
        <>
          <Metrics pairs={[[ 'Tổng sản phẩm', products.productCount], ['Có Action liên kết', products.productsWithLinks]]} />
          {products.items.length ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table aria-label="Sản phẩm quý" className={tableClass}>
                <thead className="bg-slate-50">
                  <tr>
                    <th scope="col">Sản phẩm</th><th scope="col">Lĩnh vực</th>
                    <th scope="col">Tiến độ</th><th scope="col">Action liên kết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {products.items.map(product => (
                    <tr key={product.id} className="align-top">
                      <th scope="row" className="font-medium wrap-anywhere">
                        <Link href={`/quarter-projects/${product.quarterProjectId}/products/${product.id}`} className={sourceLinkClass}>
                          {product.name}
                        </Link>
                      </th>
                      <td className="wrap-anywhere">{product.field}</td>
                      <td className="whitespace-pre-wrap wrap-anywhere">{product.progress ?? '—'}</td>
                      <td className="tabular-nums">{product.linkedActionCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-sm text-slate-600">Chưa có sản phẩm trong quý này.</p>}
        </>
      )}</SourceSection>
    </>
  );
}
