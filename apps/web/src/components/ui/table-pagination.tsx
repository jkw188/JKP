'use client';

import { useCallback, useState, type ReactNode } from 'react';

type TablePaginationProps = {
  start: number;
  end: number;
  total?: number;
  page: number;
  pageCount?: number;
  previous?: () => void;
  next?: () => void;
  pending?: boolean;
  label?: string;
};

export function TablePagination({ start, end, total, page, pageCount, previous, next, pending, label = 'dòng' }: TablePaginationProps) {
  return (
    <footer className="table-pager" aria-label={`Phân trang ${label}`} onDoubleClick={event => event.stopPropagation()}>
      <span aria-live="polite">{end ? `Hiển thị ${start}–${end}` : 'Hiển thị 0'}{total !== undefined ? ` / ${total}` : ''} {label}</span>
      <div className="pager-btns">
        <button type="button" className="pager-btn" disabled={!previous || pending} onClick={previous}>‹ Trước</button>
        <span className="pager-page" aria-live="polite">{pageCount !== undefined ? `${page} / ${pageCount}` : `Trang ${page}`}</span>
        <button type="button" className="pager-btn" disabled={!next || pending} onClick={next}>Sau ›</button>
      </div>
    </footer>
  );
}

export function useTablePage<T>(items: readonly T[], { size = 6, resetKey = '', label, pending }: {
  size?: number; resetKey?: string; label?: string; pending?: boolean;
} = {}) {
  const [selection, setSelection] = useState({ key: resetKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const page = Math.min(selection.key === resetKey ? selection.page : 1, pageCount);
  if (selection.key !== resetKey) setSelection({ key: resetKey, page });
  const offset = (page - 1) * size;
  function goTo(nextPage: number) { setSelection({ key: resetKey, page: nextPage }); }
  return {
    rows: items.slice(offset, offset + size), offset, goTo,
    footer: <TablePagination start={offset + 1} end={Math.min(items.length, offset + size)} total={items.length}
      page={page} pageCount={pageCount} label={label} pending={pending}
      previous={page > 1 ? () => goTo(page - 1) : undefined}
      next={page < pageCount ? () => goTo(page + 1) : undefined} />,
  };
}

export function useCursorPages<Cursor extends string = string>(size: number) {
  const [cursors, setCursors] = useState<(Cursor | '')[]>(['']);
  const reset = useCallback(() => setCursors(['']), []);
  return {
    cursor: cursors.at(-1)!,
    previousCursor: cursors.at(-2) ?? '',
    page: cursors.length,
    offset: (cursors.length - 1) * size,
    next: (cursor: Cursor) => setCursors(current => [...current, cursor]),
    previous: () => setCursors(current => current.length > 1 ? current.slice(0, -1) : current),
    reset,
  };
}

export function PaginatedTable({ rows, header, label, className = 'd-table w-full text-left text-sm', empty }: {
  rows: ReactNode[]; header: ReactNode; label: string; className?: string; empty?: ReactNode;
}) {
  const page = useTablePage(rows);
  return (
    <div className="paged-table-box">
      {rows.length > 0 ? (
        <div className="paged-table-scroll">
          <table className={className} aria-label={label}>
            {header}
            <tbody>{page.rows}</tbody>
          </table>
        </div>
      ) : empty}
      {page.footer}
    </div>
  );
}
