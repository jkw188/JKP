'use client';

import type { KnowledgeItemPage, KnowledgeItemQuery } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TableCard } from '@/components/ui/table-card';
import { TablePagination, useCursorPages } from '@/components/ui/table-pagination';
import { api, ApiError, apiMessage } from '@/lib/api';
import { priorityLabels, statusLabels } from './knowledge-options';

export function KnowledgeTable({ initialPage, filters, filtered }: {
  initialPage: KnowledgeItemPage; filters: KnowledgeItemQuery; filtered: boolean;
}) {
  const router = useRouter();
  const [page, setPage] = useState(initialPage);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [firstPage, setFirstPage] = useState(!filters.cursor);
  const pages = useCursorPages(6);

  async function changePage(cursor: string, direction: "next" | "previous" | "start") {
    setPending(true);
    setError("");
    const params = new URLSearchParams({ pageSize: "6" });
    for (const [key, value] of Object.entries(filters)) {
      if (value && key !== "cursor" && key !== "pageSize") params.set(key, value);
    }
    const startCursor = firstPage ? "" : filters.cursor;
    const requestedCursor = cursor || (direction === "previous" ? startCursor : undefined);
    if (requestedCursor) params.set("cursor", requestedCursor);
    try {
      setPage(await api<KnowledgeItemPage>("/knowledge/items?" + params));
      if (direction === "next") pages.next(cursor);
      if (direction === "previous") pages.previous();
      if (direction === "start") { pages.reset(); setFirstPage(true); }
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) router.replace("/login");
      else setError(apiMessage(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <TableCard count={page.items.length} pagination={
        <TablePagination start={pages.offset + 1} end={page.items.length ? pages.offset + page.items.length : 0}
          page={pages.page} label="mục" pending={pending}
          previous={pages.page > 1 ? () => void changePage(pages.previousCursor, "previous")
            : filters.cursor && !firstPage ? () => void changePage("", "start") : undefined}
          next={page.nextCursor ? () => void changePage(page.nextCursor!, "next") : undefined} />
      }>
        <div className="table-wrap"
          role="region" aria-label="Danh sách mục kiến thức" tabIndex={0}>
          {page.items.length === 0 ? (
            <p className="p-5 text-sm text-slate-700">{filtered ? 'Không tìm thấy mục phù hợp.' : 'Chưa có mục kiến thức.'}</p>
          ) : (
            <table className="d-table w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <tr>
                  {['Mã', 'Subtopic', 'Field / Technology', 'Learning Status', 'Priority', 'Active Days', 'Proficiency', 'Target Date']
                    .map(label => <th scope="col" key={label} className="px-4 py-3">{label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {page.items.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono"><span className="badge badge-mono badge-cyan">{item.code}</span></td>
                    <td className="min-w-36 max-w-64 px-4 py-3 wrap-break-word">
                      <Link className="font-semibold text-teal-900 underline-offset-4 hover:underline" href={`/knowledge/${item.id}`}>{item.subtopic}</Link>
                      {item.topic && <p className="mt-1 text-xs text-slate-600">{item.topic}</p>}
                    </td>
                    <td className="min-w-32 px-4 py-3 wrap-break-word">{item.mapping.field} / {item.mapping.technology}</td>
                    <td className="px-4 py-3"><span className="badge badge-ok">{statusLabels[item.status]}</span></td>
                    <td className="px-4 py-3">{item.priority ? <span className={item.priority === 'HIGH' ? 'badge badge-danger' : 'badge badge-warn'}>{priorityLabels[item.priority]}</span> : '—'}</td>
                    <td className="px-4 py-3 tabular-nums">{item.activeDays ?? '—'}</td>
                    <td className="min-w-28 px-4 py-3"><span className="badge badge-cyan">{item.proficiency}</span></td>
                    <td className="px-4 py-3">
                      {item.targetDate ? <time dateTime={item.targetDate} className="whitespace-nowrap">{item.targetDate}</time> : '—'}
                      {item.overdue && <span className="block text-xs font-semibold text-red-700">Quá hạn</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </TableCard>
    </>
  );
}
