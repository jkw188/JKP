'use client';

import {
  applicationDate,
  computeThreeYearEndDate,
  formatCalendarDateVn,
  type ActionStatus,
  type ActionStatusDto,
  type PeriodType,
  type PlanPeriodDto,
  type PlanScheduleDto,
  type PlanTrackingMatrixDto,
  type TrackingMatrixRowDto,
} from '@jkp/contracts';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eraser,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { PlanSheetTabs } from '@/components/plan-sheet-tabs';
import { Button, ButtonLink } from '@/components/ui/button';
import {
  getFieldColor,
  periodSheetMeta,
  savePlan,
  statusLabels,
  statusStyles,
} from '@/lib/action-management';
import { api, ApiError, apiMessage } from '@/lib/api';
import { matchesSearch } from '@/lib/search';

type DailyRangeMode = 'MONTH' | 'QUARTER' | 'YEAR';

interface DateWindow {
  key: string;
  label: string;
  from: string;
  to: string;
}

interface PopoverState {
  item: TrackingMatrixRowDto;
  period: PlanPeriodDto;
  top: number;
  left: number;
}

const weekdayShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;
const statusMenuOrder: ActionStatus[] = ['FINISHED', 'PARTIAL', 'NEW', 'REST'];

function parseIsoUtc(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoUtc(date: Date) {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addMonthsClamped(iso: string, months: number) {
  const date = parseIsoUtc(iso);
  const total = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), maxDay)));
}

function addDays(date: Date, days: number) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days));
}

function buildDailyWindows(startDate: string, endDate: string, mode: DailyRangeMode): DateWindow[] {
  const start = parseIsoUtc(startDate);
  const end = parseIsoUtc(endDate);
  const windows: DateWindow[] = [];

  if (mode === 'MONTH') {
    let year = start.getUTCFullYear();
    let month = start.getUTCMonth();
    const endYear = end.getUTCFullYear();
    const endMonth = end.getUTCMonth();
    while (year < endYear || (year === endYear && month <= endMonth)) {
      const first = new Date(Date.UTC(year, month, 1));
      const last = new Date(Date.UTC(year, month + 1, 0));
      const from = formatIsoUtc(first < start ? start : first);
      const to = formatIsoUtc(last > end ? end : last);
      const label = `Tháng ${String(month + 1).padStart(2, '0')}/${year}`;
      windows.push({ key: `${year}-${String(month + 1).padStart(2, '0')}`, label, from, to });
      month += 1;
      if (month === 12) {
        month = 0;
        year += 1;
      }
    }
    return windows;
  }

  if (mode === 'QUARTER') {
    for (let q = 0; q < 12; q += 1) {
      const qStart = addMonthsClamped(startDate, q * 3);
      const qEnd = addDays(addMonthsClamped(startDate, (q + 1) * 3), -1);
      const from = formatIsoUtc(qStart < start ? start : qStart);
      const to = formatIsoUtc(qEnd > end ? end : qEnd);
      windows.push({
        key: `Q${q + 1}`,
        label: `Quý ${q + 1} (${formatCalendarDateVn(from)} – ${formatCalendarDateVn(to)})`,
        from,
        to,
      });
    }
    return windows;
  }

  for (let y = 0; y < 3; y += 1) {
    const yStart = addMonthsClamped(startDate, y * 12);
    const yEnd = addDays(addMonthsClamped(startDate, (y + 1) * 12), -1);
    const from = formatIsoUtc(yStart < start ? start : yStart);
    const to = formatIsoUtc(yEnd > end ? end : yEnd);
    windows.push({
      key: `Y${y + 1}`,
      label: `Năm ${y + 1} (${formatCalendarDateVn(from)} – ${formatCalendarDateVn(to)})`,
      from,
      to,
    });
  }
  return windows;
}

function buildYearBuckets(startDate: string, endDate: string): DateWindow[] {
  const start = parseIsoUtc(startDate);
  const end = parseIsoUtc(endDate);
  return [0, 1, 2].map(y => {
    const yStart = addMonthsClamped(startDate, y * 12);
    const yEnd = addDays(addMonthsClamped(startDate, (y + 1) * 12), -1);
    const from = formatIsoUtc(yStart < start ? start : yStart);
    const to = formatIsoUtc(yEnd > end ? end : yEnd);
    return { key: `Y${y + 1}`, label: `Năm ${y + 1}`, from, to };
  });
}

function findWindowForDate(windows: DateWindow[], targetDate: string) {
  return windows.find(w => w.from <= targetDate && targetDate <= w.to) ?? windows[0];
}

function cellKey(itemId: string, periodId: string) {
  return `${itemId}::${periodId}`;
}

export function PlanTrackingMatrix({
  periodType,
  canWrite,
  initialSchedule,
  requestedDate,
  requestedPeriodId,
}: {
  periodType: PeriodType;
  canWrite: boolean;
  initialSchedule: PlanScheduleDto;
  requestedDate?: string;
  requestedPeriodId?: string;
}) {
  const router = useRouter();
  const today = applicationDate();
  const focusDate = requestedDate ?? today;
  const meta = periodSheetMeta[periodType];

  const [schedule, setSchedule] = useState(initialSchedule);
  const [startDateDraft, setStartDateDraft] = useState(initialSchedule.startDate ?? today);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [dailyMode, setDailyMode] = useState<DailyRangeMode>('MONTH');
  const dailyWindows = useMemo(() => {
    if (periodType !== 'DAY' || !schedule.startDate || !schedule.endDate) return [];
    return buildDailyWindows(schedule.startDate, schedule.endDate, dailyMode);
  }, [periodType, schedule.startDate, schedule.endDate, dailyMode]);

  const [selectedWindowKey, setSelectedWindowKey] = useState<string>(() => {
    if (periodType !== 'DAY' || !initialSchedule.startDate || !initialSchedule.endDate) return '';
    const windows = buildDailyWindows(initialSchedule.startDate, initialSchedule.endDate, 'MONTH');
    return findWindowForDate(windows, focusDate)?.key ?? '';
  });

  const activeDailyWindow = useMemo(() => {
    if (periodType !== 'DAY' || dailyWindows.length === 0) return undefined;
    return dailyWindows.find(w => w.key === selectedWindowKey)
      ?? findWindowForDate(dailyWindows, focusDate);
  }, [periodType, dailyWindows, selectedWindowKey, focusDate]);

  const yearBuckets = useMemo(() => {
    if (!schedule.startDate || !schedule.endDate) return [];
    return buildYearBuckets(schedule.startDate, schedule.endDate);
  }, [schedule.startDate, schedule.endDate]);

  const [yearFilter, setYearFilter] = useState<string>(() => {
    if (periodType === 'WEEK' && initialSchedule.startDate && initialSchedule.endDate) {
      const buckets = buildYearBuckets(initialSchedule.startDate, initialSchedule.endDate);
      return findWindowForDate(buckets, focusDate)?.key ?? 'Y1';
    }
    return 'ALL';
  });

  const [matrix, setMatrix] = useState<PlanTrackingMatrixDto | null>(null);
  const [statusMap, setStatusMap] = useState<Map<string, ActionStatus>>(() => new Map());
  const [savingCells, setSavingCells] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [popover, setPopover] = useState<PopoverState | null>(null);

  const tableContainerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const autoScrolledRef = useRef(false);

  const queryUrl = useMemo(() => {
    const params = new URLSearchParams({ type: periodType });
    if (periodType === 'DAY' && activeDailyWindow) {
      params.set('from', activeDailyWindow.from);
      params.set('to', activeDailyWindow.to);
    }
    return `/plan-tracking/matrix?${params.toString()}`;
  }, [periodType, activeDailyWindow]);

  const loadMatrix = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await api<PlanTrackingMatrixDto>(queryUrl, { signal });
      if (signal?.aborted) return;
      setMatrix(data);
      const nextMap = new Map<string, ActionStatus>();
      for (const entry of data.statuses) {
        nextMap.set(cellKey(entry.itemId, entry.periodId), entry.status);
      }
      setStatusMap(nextMap);
    } catch (error) {
      if (signal?.aborted) return;
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setErrorMessage(apiMessage(error));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [queryUrl, router]);

  useEffect(() => {
    const controller = new AbortController();
    void loadMatrix(controller.signal);
    return () => controller.abort();
  }, [loadMatrix]);

  const visiblePeriods = useMemo(() => {
    if (!matrix) return [];
    if ((periodType === 'WEEK' || periodType === 'MONTH') && yearFilter !== 'ALL') {
      const bucket = yearBuckets.find(b => b.key === yearFilter);
      if (bucket) {
        return matrix.periods.filter(period => period.endDate >= bucket.from && period.startDate <= bucket.to);
      }
    }
    return matrix.periods;
  }, [matrix, periodType, yearFilter, yearBuckets]);

  const currentPeriodId = useMemo(() => {
    if (!matrix) return undefined;
    if (requestedPeriodId && matrix.periods.some(p => p.id === requestedPeriodId)) {
      return requestedPeriodId;
    }
    const target = requestedDate ?? today;
    return matrix.periods.find(p => p.startDate <= target && target <= p.endDate)?.id;
  }, [matrix, requestedPeriodId, requestedDate, today]);

  const scrollToPeriod = useCallback((periodId?: string) => {
    if (!periodId || !tableContainerRef.current) return;
    const headerEl = tableContainerRef.current.querySelector<HTMLElement>(`[data-period-col="${periodId}"]`);
    headerEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }, []);

  useEffect(() => {
    if (loading || !matrix || autoScrolledRef.current) return;
    if (requestedPeriodId && (periodType === 'WEEK' || periodType === 'MONTH')) {
      const targetPeriod = matrix.periods.find(p => p.id === requestedPeriodId);
      if (targetPeriod) {
        const bucket = yearBuckets.find(b => targetPeriod.endDate >= b.from && targetPeriod.startDate <= b.to);
        if (bucket && yearFilter !== 'ALL' && yearFilter !== bucket.key) {
          setYearFilter(bucket.key);
          return;
        }
      }
    }
    if (currentPeriodId) {
      autoScrolledRef.current = true;
      requestAnimationFrame(() => scrollToPeriod(currentPeriodId));
    }
  }, [loading, matrix, currentPeriodId, requestedPeriodId, periodType, yearBuckets, yearFilter, scrollToPeriod]);

  const fields = useMemo(() => {
    if (!matrix) return [];
    const map = new Map<string, string>();
    for (const item of matrix.items) {
      if (!map.has(item.fieldId)) map.set(item.fieldId, item.fieldName);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [matrix]);

  const fieldIndexMap = useMemo(() => new Map(fields.map((field, index) => [field.id, index])), [fields]);

  const { actionRows, reviewRows } = useMemo(() => {
    if (!matrix) return { actionRows: [] as TrackingMatrixRowDto[], reviewRows: [] as TrackingMatrixRowDto[] };
    const query = searchQuery.trim();
    const filtered = matrix.items.filter(item => {
      if (selectedFieldId && item.fieldId !== selectedFieldId) return false;
      if (!query) return true;
      const haystack = `${item.fieldName} ${item.name} ${item.blockLabel ?? ''} ${item.targetText ?? ''}`;
      return matchesSearch(haystack, query);
    });
    return {
      actionRows: filtered.filter(item => item.kind === 'ACTION'),
      reviewRows: filtered.filter(item => item.kind === 'FIELD_REVIEW'),
    };
  }, [matrix, searchQuery, selectedFieldId]);

  const todayStats = useMemo(() => {
    if (!currentPeriodId || actionRows.length === 0) return null;
    let finished = 0;
    let rest = 0;
    for (const row of actionRows) {
      const value = statusMap.get(cellKey(row.itemId, currentPeriodId));
      if (value === 'FINISHED') finished += 1;
      else if (value === 'REST') rest += 1;
    }
    const eligible = actionRows.length - rest;
    return { finished, eligible, total: actionRows.length };
  }, [currentPeriodId, actionRows, statusMap]);

  const updateCellStatus = useCallback(async (
    item: TrackingMatrixRowDto,
    period: PlanPeriodDto,
    nextStatus: ActionStatus | null,
  ) => {
    if (!canWrite) return;
    const key = cellKey(item.itemId, period.id);
    const previous = statusMap.get(key) ?? null;
    if (previous === nextStatus) {
      setPopover(null);
      return;
    }

    setPopover(null);
    setErrorMessage('');
    setStatusMap(prev => {
      const next = new Map(prev);
      if (nextStatus === null) next.delete(key);
      else next.set(key, nextStatus);
      return next;
    });
    setSavingCells(prev => new Set(prev).add(key));

    try {
      const saved = await savePlan<ActionStatusDto>(
        `/plan-tracking/${period.id}/items/${item.itemId}/status`,
        'PUT',
        { status: nextStatus },
      );
      setStatusMap(prev => {
        const next = new Map(prev);
        if (saved.status === null) next.delete(key);
        else next.set(key, saved.status);
        return next;
      });
    } catch (error) {
      setStatusMap(prev => {
        const next = new Map(prev);
        if (previous === null) next.delete(key);
        else next.set(key, previous);
        return next;
      });
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setErrorMessage(`Không thể lưu "${item.name}": ${apiMessage(error)}`);
    } finally {
      setSavingCells(prev => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }, [canWrite, statusMap, router]);

  useEffect(() => {
    if (!popover) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (!popover) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setPopover(null);
      } else if (event.key === '1') {
        event.preventDefault();
        void updateCellStatus(popover.item, popover.period, 'FINISHED');
      } else if (event.key === '2') {
        event.preventDefault();
        void updateCellStatus(popover.item, popover.period, 'PARTIAL');
      } else if (event.key === '3') {
        event.preventDefault();
        void updateCellStatus(popover.item, popover.period, 'NEW');
      } else if (event.key === '4') {
        event.preventDefault();
        void updateCellStatus(popover.item, popover.period, 'REST');
      } else if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
        event.preventDefault();
        void updateCellStatus(popover.item, popover.period, null);
      }
    }
    function handlePointerDown(event: globalThis.MouseEvent) {
      if (popoverRef.current && event.target instanceof Node && !popoverRef.current.contains(event.target)) {
        setPopover(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [popover, updateCellStatus]);

  function handleCellClick(
    event: MouseEvent<HTMLButtonElement>,
    item: TrackingMatrixRowDto,
    period: PlanPeriodDto,
  ) {
    if (!canWrite) return;
    if (event.shiftKey) {
      const current = statusMap.get(cellKey(item.itemId, period.id)) ?? null;
      void updateCellStatus(item, period, current === 'FINISHED' ? null : 'FINISHED');
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const popoverWidth = 192;
    const popoverHeight = 230;
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - popoverWidth - 12);
    const top = rect.bottom + popoverHeight > window.innerHeight
      ? Math.max(8, rect.top - popoverHeight - 6)
      : rect.bottom + 6;
    setPopover({ item, period, top, left });
  }

  function stepDailyWindow(delta: number) {
    if (!activeDailyWindow) return;
    const idx = dailyWindows.findIndex(w => w.key === activeDailyWindow.key);
    const next = dailyWindows[idx + delta];
    if (next) {
      setSelectedWindowKey(next.key);
      autoScrolledRef.current = false;
    }
  }

  function jumpToToday() {
    if (periodType === 'DAY') {
      const targetWindow = findWindowForDate(dailyWindows, today);
      if (targetWindow && targetWindow.key !== activeDailyWindow?.key) {
        setSelectedWindowKey(targetWindow.key);
        autoScrolledRef.current = false;
        return;
      }
    } else if ((periodType === 'WEEK' || periodType === 'MONTH') && yearFilter !== 'ALL') {
      const bucket = findWindowForDate(yearBuckets, today);
      if (bucket && bucket.key !== yearFilter) {
        setYearFilter(bucket.key);
      }
    }
    const todayPeriod = matrix?.periods.find(p => p.startDate <= today && today <= p.endDate);
    if (todayPeriod) scrollToPeriod(todayPeriod.id);
  }

  async function handleQuickCreateSchedule() {
    if (!canWrite || !/^\d{4}-\d{2}-\d{2}$/.test(startDateDraft)) return;
    setSavingSchedule(true);
    setErrorMessage('');
    try {
      const created = await savePlan<PlanScheduleDto>('/plan-periods/schedule', 'PUT', {
        startDate: startDateDraft,
      });
      setSchedule(created);
      if (periodType === 'DAY' && created.startDate && created.endDate) {
        const nextWindows = buildDailyWindows(created.startDate, created.endDate, dailyMode);
        setSelectedWindowKey(findWindowForDate(nextWindows, today)?.key ?? '');
      }
      if (periodType === 'WEEK' && created.startDate && created.endDate) {
        const nextBuckets = buildYearBuckets(created.startDate, created.endDate);
        setYearFilter(findWindowForDate(nextBuckets, today)?.key ?? 'Y1');
      }
      autoScrolledRef.current = false;
      router.refresh();
      await loadMatrix();
    } catch (error) {
      setErrorMessage(apiMessage(error));
    } finally {
      setSavingSchedule(false);
    }
  }

  const dailyWindowIndex = activeDailyWindow
    ? dailyWindows.findIndex(w => w.key === activeDailyWindow.key)
    : -1;

  const hasPeriods = Boolean(schedule.startDate && (periodType !== 'DAY' ? (matrix?.periods.length ?? 0) > 0 : dailyWindows.length > 0));
  const previewEndDate = /^\d{4}-\d{2}-\d{2}$/.test(startDateDraft) ? computeThreeYearEndDate(startDateDraft) : null;

  function renderPeriodHeader(period: PlanPeriodDto, index: number) {
    const isCurrent = period.id === currentPeriodId;
    if (periodType === 'DAY') {
      const date = parseIsoUtc(period.startDate);
      const dayOfWeek = weekdayShort[date.getUTCDay()];
      const isWeekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
      const [, month, day] = period.startDate.split('-');
      return (
        <th
          key={period.id}
          scope="col"
          data-period-col={period.id}
          className={`sticky top-0 z-20 min-w-[78px] border-b border-r border-indigo-700/60 px-1.5 py-2 text-center font-semibold text-white ${
            isCurrent
              ? 'bg-teal-700'
              : isWeekend
                ? 'bg-[#3D3A94]'
                : 'bg-[#312E81]'
          }`}
        >
          <div className="text-[10px] font-medium uppercase opacity-80">{dayOfWeek}</div>
          <div className="text-xs font-bold leading-tight">{day}/{month}</div>
          {isCurrent && <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wide text-teal-100">Hôm nay</div>}
        </th>
      );
    }

    if (periodType === 'WEEK') {
      return (
        <th
          key={period.id}
          scope="col"
          data-period-col={period.id}
          className={`sticky top-0 z-20 min-w-[104px] border-b border-r border-indigo-700/60 px-2 py-2 text-center text-white ${
            isCurrent ? 'bg-teal-700' : 'bg-[#312E81]'
          }`}
        >
          <div className="text-[10px] font-medium opacity-75">{period.label || `Tuần ${index + 1}`}</div>
          <div className="text-[11px] font-bold leading-tight">{formatCalendarDateVn(period.startDate)}</div>
          <div className="border-t border-white/20 pt-0.5 text-[11px] font-medium leading-tight opacity-90">
            {formatCalendarDateVn(period.endDate)}
          </div>
        </th>
      );
    }

    return (
      <th
        key={period.id}
        scope="col"
        data-period-col={period.id}
        className={`sticky top-0 z-20 ${
          periodType === 'TRIENNIALLY' ? 'min-w-[220px]' : periodType === 'YEAR' ? 'min-w-[170px]' : 'min-w-[120px]'
        } border-b border-r border-indigo-700/60 px-2.5 py-2 text-center text-white ${
          isCurrent ? 'bg-teal-700' : 'bg-[#312E81]'
        }`}
      >
        <div className="text-xs font-bold leading-snug">{period.label}</div>
        <div className="text-[10px] font-normal leading-tight opacity-85">{formatCalendarDateVn(period.startDate)}</div>
        <div className="text-[10px] font-normal leading-tight opacity-85">{formatCalendarDateVn(period.endDate)}</div>
      </th>
    );
  }

  function renderRow(row: TrackingMatrixRowDto) {
    const color = getFieldColor(fieldIndexMap.get(row.fieldId) ?? 0);
    const isReview = row.kind === 'FIELD_REVIEW';
    const rowLabelBg = isReview ? 'bg-[#F3EEF8]' : color.cellBg;
    const prefix = row.blockLabel ? `[${row.blockLabel}] ` : '[TỰ ĐỘNG] ';
    const title = isReview
      ? `${row.name} ${row.fieldName}`
      : periodType === 'DAY'
        ? `${prefix}${row.name}`
        : row.name;
    const subtitle = row.targetText ?? (isReview ? meta.reviewSubtitle : null);

    return (
      <tr key={row.itemId} className="group">
        <th
          scope="row"
          className={`sticky left-0 z-10 w-[280px] min-w-[240px] max-w-[320px] border-b border-r border-slate-300/80 ${rowLabelBg} px-3 py-2 text-left align-middle`}
        >
          <div className="wrap-anywhere text-xs font-bold leading-snug text-slate-900">{title}</div>
          {subtitle && (
            <div className="mt-0.5 whitespace-pre-line wrap-anywhere text-[11px] font-normal leading-snug text-slate-700">
              {subtitle}
            </div>
          )}
          {!isReview && periodType !== 'DAY' && (
            <div className="mt-0.5 text-[10px] font-medium text-slate-500">
              {row.fieldName}{row.blockLabel ? ` · ${row.blockLabel}` : ''}
            </div>
          )}
        </th>
        {visiblePeriods.map(period => {
          const key = cellKey(row.itemId, period.id);
          const status = statusMap.get(key) ?? null;
          const isSaving = savingCells.has(key);
          const isCurrent = period.id === currentPeriodId;
          const isWeekend = periodType === 'DAY' && (() => {
            const dow = parseIsoUtc(period.startDate).getUTCDay();
            return dow === 0 || dow === 6;
          })();
          const isActivePopover = popover?.item.itemId === row.itemId && popover?.period.id === period.id;

          return (
            <td
              key={period.id}
              className={`border-b border-r border-slate-200 p-1 text-center align-middle ${
                isCurrent ? 'bg-teal-50/50' : isWeekend ? 'bg-slate-50/80' : 'bg-white'
              }`}
            >
              {canWrite ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={event => handleCellClick(event, row, period)}
                  aria-label={`${title} — ${period.label}: ${status ? statusLabels[status] : 'Trống'}`}
                  title={canWrite ? 'Nhấn để chọn trạng thái • Shift+Click để đánh dấu nhanh FINISHED' : undefined}
                  className={`flex h-9 w-full items-center justify-center rounded-md border px-1.5 text-[11px] font-bold tracking-tight transition-all focus-visible:outline-2 focus-visible:outline-teal-700 ${
                    status
                      ? statusStyles[status].cell
                      : 'border-transparent bg-transparent text-slate-300 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-500'
                  } ${isActivePopover ? 'ring-2 ring-teal-600' : ''} ${isSaving ? 'opacity-60' : ''}`}
                >
                  {isSaving ? '…' : status ? status : '·'}
                </button>
              ) : (
                <span
                  className={`inline-flex h-8 w-full items-center justify-center rounded-md border px-1.5 text-[11px] font-bold ${
                    status ? statusStyles[status].pill : 'border-transparent text-slate-300'
                  }`}
                >
                  {status ?? '—'}
                </span>
              )}
            </td>
          );
        })}
      </tr>
    );
  }

  return (
    <>
      <PlanSheetTabs active={periodType} schedule={schedule} />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-base font-bold text-slate-900">
              {meta.sheetName} <span className="text-sm font-normal text-slate-500">· {meta.vnLabel}</span>
            </h1>

            {periodType === 'DAY' && dailyWindows.length > 0 && activeDailyWindow && (
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                  {(['MONTH', 'QUARTER', 'YEAR'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setDailyMode(mode);
                        if (schedule.startDate && schedule.endDate) {
                          const nextWindows = buildDailyWindows(schedule.startDate, schedule.endDate, mode);
                          setSelectedWindowKey(findWindowForDate(nextWindows, activeDailyWindow.from)?.key ?? '');
                          autoScrolledRef.current = false;
                        }
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold ${
                        dailyMode === mode ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'MONTH' ? 'Tháng' : mode === 'QUARTER' ? 'Quý' : 'Năm'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Khoảng trước"
                    disabled={dailyWindowIndex <= 0}
                    onClick={() => stepDailyWindow(-1)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <select
                    aria-label="Chọn khoảng thời gian"
                    value={activeDailyWindow.key}
                    onChange={event => {
                      setSelectedWindowKey(event.target.value);
                      autoScrolledRef.current = false;
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-700"
                  >
                    {dailyWindows.map(window => (
                      <option key={window.key} value={window.key}>{window.label}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Khoảng sau"
                    disabled={dailyWindowIndex < 0 || dailyWindowIndex >= dailyWindows.length - 1}
                    onClick={() => stepDailyWindow(1)}
                    className="grid size-8 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {(periodType === 'WEEK' || periodType === 'MONTH') && yearBuckets.length > 0 && (
              <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                {yearBuckets.map(bucket => (
                  <button
                    key={bucket.key}
                    type="button"
                    onClick={() => setYearFilter(bucket.key)}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      yearFilter === bucket.key ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {bucket.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setYearFilter('ALL')}
                  className={`rounded-md px-2.5 py-1 font-semibold ${
                    yearFilter === 'ALL' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả ({matrix?.periods.length ?? 0})
                </button>
              </div>
            )}

            {hasPeriods && (
              <Button
                type="button"
                variant="outline"
                onClick={jumpToToday}
                className="min-h-8 px-2.5 py-1 text-xs"
              >
                <Crosshair size={13} aria-hidden="true" />
                {periodType === 'DAY' ? 'Hôm nay' : 'Kỳ hiện tại'}
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Tìm action, block…"
                aria-label="Tìm Action"
                className="w-44 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-teal-700"
              />
            </div>
            <select
              aria-label="Lọc theo lĩnh vực"
              value={selectedFieldId}
              onChange={event => setSelectedFieldId(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-teal-700"
            >
              <option value="">Tất cả lĩnh vực</option>
              {fields.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {statusMenuOrder.map(status => (
              <span
                key={status}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-semibold ${statusStyles[status].pill}`}
              >
                <span className={`size-1.5 rounded-full ${statusStyles[status].dot}`} aria-hidden="true" />
                {status} · {statusLabels[status]}
              </span>
            ))}
            {canWrite && (
              <span className="text-slate-500">
                Mẹo: Nhấn vào ô để chọn trạng thái, hoặc <strong>Shift + Click</strong> để đánh dấu nhanh <strong>FINISHED</strong>.
              </span>
            )}
          </div>
          {todayStats && (
            <span className="font-semibold text-teal-800">
              Kỳ hiện tại: {todayStats.finished}/{todayStats.eligible} hoàn thành
            </span>
          )}
        </div>

        {errorMessage && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {errorMessage}
          </p>
        )}
      </div>

      {!schedule.startDate && !loading ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <CalendarDays size={36} aria-hidden="true" className="text-teal-700" />
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">Chưa có ngày bắt đầu kế hoạch 3 năm</h2>
            <p className="max-w-md text-sm text-slate-600">
              Hãy chọn ngày bắt đầu cho kế hoạch 3 năm để hệ thống tự động tạo đầy đủ lịch theo dõi Daily, Weekly, Monthly, Quarterly, Yearly và Triennially.
            </p>
          </div>
          {canWrite ? (
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <input
                type="date"
                aria-label="Chọn ngày bắt đầu kế hoạch 3 năm"
                value={startDateDraft}
                onChange={event => setStartDateDraft(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              {previewEndDate && (
                <span className="text-xs text-slate-600">→ {formatCalendarDateVn(previewEndDate)}</span>
              )}
              <Button type="button" disabled={savingSchedule || !previewEndDate} onClick={() => void handleQuickCreateSchedule()}>
                {savingSchedule ? 'Đang tạo lịch…' : 'Tạo kế hoạch 3 năm'}
              </Button>
            </div>
          ) : (
            <ButtonLink href="/action-plan" variant="outline">Mở Action Plan</ButtonLink>
          )}
        </div>
      ) : loading && !matrix ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white p-10 text-sm text-slate-600">
          Đang tải bảng {meta.sheetName}…
        </div>
      ) : matrix && matrix.items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-base font-semibold text-slate-900">Chưa có Action nào trong kế hoạch 3 năm</p>
          <p className="max-w-md text-sm text-slate-600">
            Hãy vào trang Action Plan để thêm thủ công hoặc Import nhanh từ file Excel, sau đó quay lại đây để đánh dấu tiến độ.
          </p>
          <ButtonLink href="/action-plan">Cấu hình Action Plan</ButtonLink>
        </div>
      ) : visiblePeriods.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm text-slate-600">Chưa có kỳ {meta.sheetName} trong khoảng thời gian đã chọn.</p>
          <Link href="/action-plan" className="text-sm font-semibold text-teal-800 hover:underline">
            Cấu hình lại ngày bắt đầu trên trang Action Plan
          </Link>
        </div>
      ) : (
        <div
          ref={tableContainerRef}
          className="workspace-panel relative rounded-xl border border-slate-200 bg-white"
          role="region"
          aria-label={`Bảng đánh dấu ${meta.sheetName}`}
          tabIndex={0}
        >
          {loading && (
            <div className="sticky left-0 top-0 z-40 bg-teal-50/90 px-3 py-1 text-center text-xs font-medium text-teal-900">
              Đang tải dữ liệu…
            </div>
          )}
          <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 top-0 z-30 w-[280px] min-w-[240px] max-w-[320px] border-b border-r border-indigo-700/60 bg-[#312E81] px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-white"
                >
                  ACTION
                </th>
                {visiblePeriods.map((period, index) => renderPeriodHeader(period, index))}
              </tr>
            </thead>
            <tbody>
              {actionRows.map(renderRow)}
              {reviewRows.length > 0 && (
                <>
                  <tr>
                    <td
                      colSpan={visiblePeriods.length + 1}
                      className="sticky left-0 z-10 border-b border-t-2 border-slate-300 bg-slate-100 px-3 py-2 text-[11px] font-bold uppercase tracking-wide text-slate-700"
                    >
                      Báo cáo tổng hợp theo lĩnh vực
                    </td>
                  </tr>
                  {reviewRows.map(renderRow)}
                </>
              )}
              {actionRows.length === 0 && reviewRows.length === 0 && (
                <tr>
                  <td colSpan={visiblePeriods.length + 1} className="px-4 py-8 text-center text-sm text-slate-500">
                    Không có Action phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {popover && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={`Chọn trạng thái cho ${popover.item.name}`}
          style={{ top: popover.top, left: popover.left }}
          className="fixed z-50 w-48 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
        >
          <div className="mb-1.5 border-b border-slate-100 pb-1.5">
            <p className="truncate text-xs font-bold text-slate-900" title={popover.item.name}>
              {popover.item.name}
            </p>
            <p className="text-[11px] text-slate-500">{popover.period.label}</p>
          </div>
          <div className="flex flex-col gap-1">
            {statusMenuOrder.map((option, idx) => {
              const current = statusMap.get(cellKey(popover.item.itemId, popover.period.id)) === option;
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => void updateCellStatus(popover.item, popover.period, option)}
                  className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${statusStyles[option].pill} ${
                    current ? 'ring-2 ring-teal-700' : 'hover:brightness-95'
                  }`}
                >
                  <span>{option} · {statusLabels[option]}</span>
                  <kbd className="rounded bg-white/70 px-1 text-[10px] font-normal text-slate-600">{idx + 1}</kbd>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void updateCellStatus(popover.item, popover.period, null)}
              className="mt-0.5 flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-1.5">
                <Eraser size={12} aria-hidden="true" /> Xóa đánh dấu
              </span>
              <kbd className="rounded bg-slate-100 px-1 text-[10px] text-slate-500">Del</kbd>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
