'use client';

import { formatCalendarDateVn, type PeriodType } from '@jkp/contracts';
import { CalendarDays, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { periodSheetMeta, periodSheetOrder } from '@/lib/action-management';

export function PlanSheetTabs({
  active,
  schedule,
}: {
  active: 'ACTION_PLAN' | PeriodType;
  schedule?: { startDate: string | null; endDate: string | null };
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
      <nav aria-label="Các sheet kế hoạch 3 năm" className="flex flex-wrap items-center gap-1">
        <Link
          href="/action-plan"
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
            active === 'ACTION_PLAN'
              ? 'bg-[#312E81] text-white shadow-xs'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <ClipboardList size={15} aria-hidden="true" />
          Action Plan
        </Link>
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-slate-200" />
        {periodSheetOrder.map(type => {
          const meta = periodSheetMeta[type];
          const isCurrent = active === type;
          return (
            <Link
              key={type}
              href={meta.href}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                isCurrent
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-teal-50 hover:text-teal-900'
              }`}
            >
              {meta.sheetName}
            </Link>
          );
        })}
      </nav>
      {schedule && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
          <CalendarDays size={14} aria-hidden="true" className="text-teal-700" />
          {schedule.startDate && schedule.endDate ? (
            <span>
              Kế hoạch 3 năm:{' '}
              <strong className="text-slate-900">
                {formatCalendarDateVn(schedule.startDate)} – {formatCalendarDateVn(schedule.endDate)}
              </strong>
            </span>
          ) : (
            <span className="text-amber-700">Chưa cấu hình ngày bắt đầu kế hoạch 3 năm</span>
          )}
        </div>
      )}
    </div>
  );
}
