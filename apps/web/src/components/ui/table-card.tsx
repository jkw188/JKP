'use client';

import { useState, type ReactNode } from 'react';
import { Glyph } from './glyph';

export function TableCard({ children, count, compact: initialCompact = false, label, pagination }: {
  children: ReactNode;
  count: number;
  compact?: boolean;
  label?: string;
  pagination?: ReactNode;
}) {
  const [compact, setCompact] = useState(initialCompact);
  return (
    <div className={`card workspace-panel table-card${compact ? ' compact' : ''}${pagination ? ' paginated-table-card' : ''}`}>
      {children}
      {pagination ?? <div className="table-footer">
        <span>{label ?? `${count} dòng dữ liệu`}</span>
        <button type="button" className="table-density" aria-pressed={compact} onClick={() => setCompact(!compact)}>
          <Glyph name="menu" /> {compact ? 'Giãn dòng' : 'Thu gọn dòng'}
        </button>
      </div>}
    </div>
  );
}
