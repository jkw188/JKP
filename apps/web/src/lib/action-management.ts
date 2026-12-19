import type { ActionStatus, PeriodType } from '@jkp/contracts';
import { api } from './api';

export const periodLabels: Record<PeriodType, string> = {
  DAY: 'Ngày',
  WEEK: 'Tuần',
  MONTH: 'Tháng',
  QUARTER: 'Quý',
  YEAR: 'Năm',
  TRIENNIALLY: '3 năm',
};

export const periodColumnOrder: PeriodType[] = [
  'TRIENNIALLY',
  'YEAR',
  'QUARTER',
  'MONTH',
  'WEEK',
  'DAY',
];

export const periodColumnHeaders: Record<PeriodType, string> = {
  TRIENNIALLY: 'TRIENNIALLY',
  YEAR: 'YEARLY',
  QUARTER: 'QUARTERLY',
  MONTH: 'MONTHLY',
  WEEK: 'WEEKLY',
  DAY: 'DAILY',
};

export const periodSheetOrder: PeriodType[] = [
  'DAY',
  'WEEK',
  'MONTH',
  'QUARTER',
  'YEAR',
  'TRIENNIALLY',
];

export interface PeriodSheetMeta {
  slug: string;
  href: string;
  sheetName: string;
  label: string;
  vnLabel: string;
  reviewSubtitle: string;
}

export const periodSheetMeta: Record<PeriodType, PeriodSheetMeta> = {
  DAY: {
    slug: 'daily',
    href: '/plan-tracking/daily',
    sheetName: 'Daily',
    label: 'Daily',
    vnLabel: 'Theo ngày',
    reviewSubtitle: '',
  },
  WEEK: {
    slug: 'weekly',
    href: '/plan-tracking/weekly',
    sheetName: 'Weekly',
    label: 'Weekly',
    vnLabel: 'Theo tuần',
    reviewSubtitle: '',
  },
  MONTH: {
    slug: 'monthly',
    href: '/plan-tracking/monthly',
    sheetName: 'Monthly',
    label: 'Monthly',
    vnLabel: 'Theo tháng',
    reviewSubtitle: '1 báo cáo tổng hợp tháng',
  },
  QUARTER: {
    slug: 'quarterly',
    href: '/plan-tracking/quarterly',
    sheetName: 'Quarterly',
    label: 'Quarterly',
    vnLabel: 'Theo quý',
    reviewSubtitle: '1 báo cáo tổng hợp chu kỳ 3 tháng',
  },
  YEAR: {
    slug: 'yearly',
    href: '/plan-tracking/yearly',
    sheetName: 'Yearly',
    label: 'Yearly',
    vnLabel: 'Theo năm',
    reviewSubtitle: '1 báo cáo tổng hợp chu kỳ 12 tháng',
  },
  TRIENNIALLY: {
    slug: 'triennially',
    href: '/plan-tracking/triennially',
    sheetName: 'Triennially',
    label: 'Triennially',
    vnLabel: 'Chu kỳ 3 năm',
    reviewSubtitle: '1 báo cáo tổng hợp 3 năm',
  },
};

export const statusLabels: Record<ActionStatus, string> = {
  NEW: 'Mới',
  PARTIAL: 'Một phần',
  FINISHED: 'Hoàn thành',
  REST: 'Nghỉ',
};

export const statusStyles: Record<ActionStatus, { cell: string; pill: string; dot: string }> = {
  FINISHED: {
    cell: 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200/80 border-emerald-200',
    pill: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dot: 'bg-emerald-600',
  },
  PARTIAL: {
    cell: 'bg-amber-100 text-amber-950 hover:bg-amber-200/80 border-amber-200',
    pill: 'bg-amber-100 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
  },
  NEW: {
    cell: 'bg-sky-100 text-sky-950 hover:bg-sky-200/80 border-sky-200',
    pill: 'bg-sky-100 text-sky-900 border-sky-300',
    dot: 'bg-sky-600',
  },
  REST: {
    cell: 'bg-slate-200 text-slate-800 hover:bg-slate-300/80 border-slate-300',
    pill: 'bg-slate-200 text-slate-800 border-slate-300',
    dot: 'bg-slate-500',
  },
};

export const fieldColorPalette = [
  { rowBg: 'bg-[#EEF5FC]', cellBg: 'bg-[#DDEBF7]', badgeBg: 'bg-sky-100 text-sky-900', hex: 'FFDDEBF7' },
  { rowBg: 'bg-[#F0F7EC]', cellBg: 'bg-[#E2F0D9]', badgeBg: 'bg-emerald-100 text-emerald-900', hex: 'FFE2F0D9' },
  { rowBg: 'bg-[#FDF1EA]', cellBg: 'bg-[#FCE4D6]', badgeBg: 'bg-orange-100 text-orange-900', hex: 'FFFCE4D6' },
  { rowBg: 'bg-[#F3F0F8]', cellBg: 'bg-[#E4DFEC]', badgeBg: 'bg-violet-100 text-violet-900', hex: 'FFE4DFEC' },
  { rowBg: 'bg-[#FFF9E6]', cellBg: 'bg-[#FFF2CC]', badgeBg: 'bg-amber-100 text-amber-900', hex: 'FFFFF2CC' },
  { rowBg: 'bg-[#ECF4E8]', cellBg: 'bg-[#D9EAD3]', badgeBg: 'bg-lime-100 text-lime-900', hex: 'FFD9EAD3' },
  { rowBg: 'bg-[#EDF1FA]', cellBg: 'bg-[#D9E1F2]', badgeBg: 'bg-indigo-100 text-indigo-900', hex: 'FFD9E1F2' },
  { rowBg: 'bg-[#FBEAEA]', cellBg: 'bg-[#F4CCCC]', badgeBg: 'bg-rose-100 text-rose-900', hex: 'FFF4CCCC' },
  { rowBg: 'bg-[#F4F5F6]', cellBg: 'bg-[#EDEDED]', badgeBg: 'bg-slate-200 text-slate-800', hex: 'FFEDEDED' },
] as const;

export function getFieldColor(index: number) {
  return fieldColorPalette[((index % fieldColorPalette.length) + fieldColorPalette.length) % fieldColorPalette.length];
}

export function savePlan<T>(path: string, method: 'POST' | 'PATCH' | 'PUT', body: object) {
  return api<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function deletePlan<T>(path: string) {
  return api<T>(path, { method: 'DELETE' });
}
