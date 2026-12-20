import type { PeriodType } from './quarterly-planning';

export interface GeneratedPlanPeriod {
  periodType: PeriodType;
  label: string;
  startDate: string;
  endDate: string;
}

function utcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return utcDate(year, month - 1, day);
}

function formatIsoDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatCalendarDateVn(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

function addDaysUtc(date: Date, days: number): Date {
  return utcDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days);
}

function addMonthsClampedUtc(date: Date, months: number): Date {
  const totalMonths = date.getUTCFullYear() * 12 + date.getUTCMonth() + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = utcDate(targetYear, targetMonth + 1, 0).getUTCDate();
  const day = Math.min(date.getUTCDate(), maxDay);
  return utcDate(targetYear, targetMonth, day);
}

export function computeThreeYearEndDate(startDate: string): string {
  const start = parseIsoDate(startDate);
  const end = addDaysUtc(addMonthsClampedUtc(start, 36), -1);
  return formatIsoDate(end);
}

export function generateThreeYearQuarters(startDate: string): GeneratedPlanPeriod[] {
  const start = parseIsoDate(startDate);
  return Array.from({ length: 12 }, (_, index) => ({
    periodType: 'QUARTER',
    label: `Quý ${index + 1}`,
    startDate: formatIsoDate(addMonthsClampedUtc(start, index * 3)),
    endDate: formatIsoDate(addDaysUtc(addMonthsClampedUtc(start, (index + 1) * 3), -1)),
  }));
}

export function generateThreeYearPeriods(startDate: string): GeneratedPlanPeriod[] {
  const start = parseIsoDate(startDate);
  const end = addDaysUtc(addMonthsClampedUtc(start, 36), -1);
  const endIso = formatIsoDate(end);
  const periods: GeneratedPlanPeriod[] = [];

  periods.push({
    periodType: 'TRIENNIALLY',
    label: '3 năm',
    startDate,
    endDate: endIso,
  });

  for (let yearIndex = 0; yearIndex < 3; yearIndex += 1) {
    const yearStart = addMonthsClampedUtc(start, yearIndex * 12);
    const yearEnd = addDaysUtc(addMonthsClampedUtc(start, (yearIndex + 1) * 12), -1);
    periods.push({
      periodType: 'YEAR',
      label: `Năm ${yearIndex + 1}`,
      startDate: formatIsoDate(yearStart),
      endDate: formatIsoDate(yearEnd),
    });
  }

  periods.push(...generateThreeYearQuarters(startDate));

  let cursorYear = start.getUTCFullYear();
  let cursorMonth = start.getUTCMonth();
  const endYear = end.getUTCFullYear();
  const endMonth = end.getUTCMonth();
  while (cursorYear < endYear || (cursorYear === endYear && cursorMonth <= endMonth)) {
    const monthFirst = utcDate(cursorYear, cursorMonth, 1);
    const monthLast = utcDate(cursorYear, cursorMonth + 1, 0);
    const clampedStart = monthFirst.getTime() < start.getTime() ? start : monthFirst;
    const clampedEnd = monthLast.getTime() > end.getTime() ? end : monthLast;
    periods.push({
      periodType: 'MONTH',
      label: `${String(cursorMonth + 1).padStart(2, '0')}/${String(cursorYear).padStart(4, '0')}`,
      startDate: formatIsoDate(clampedStart),
      endDate: formatIsoDate(clampedEnd),
    });
    cursorMonth += 1;
    if (cursorMonth === 12) {
      cursorMonth = 0;
      cursorYear += 1;
    }
  }

  let weekCursor = start;
  let weekIndex = 1;
  while (weekCursor.getTime() <= end.getTime()) {
    const daysUntilSunday = (7 - weekCursor.getUTCDay()) % 7;
    const candidateEnd = addDaysUtc(weekCursor, daysUntilSunday);
    const weekEnd = candidateEnd.getTime() > end.getTime() ? end : candidateEnd;
    periods.push({
      periodType: 'WEEK',
      label: `Tuần ${weekIndex}`,
      startDate: formatIsoDate(weekCursor),
      endDate: formatIsoDate(weekEnd),
    });
    weekCursor = addDaysUtc(weekEnd, 1);
    weekIndex += 1;
  }

  let dayCursor = start;
  while (dayCursor.getTime() <= end.getTime()) {
    const iso = formatIsoDate(dayCursor);
    periods.push({
      periodType: 'DAY',
      label: formatCalendarDateVn(iso),
      startDate: iso,
      endDate: iso,
    });
    dayCursor = addDaysUtc(dayCursor, 1);
  }

  return periods;
}
