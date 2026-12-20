import { COMPLETED_EARLY_STATUS, type PeriodType, type TrackingStatusColor } from '@jkp/contracts';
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

export const statusLabels: Record<string, string> = {
  NEW: 'Mới',
  PARTIAL: 'Một phần',
  FINISHED: 'Hoàn thành',
  [COMPLETED_EARLY_STATUS]: 'Hoàn thành sớm',
  REST: 'Nghỉ',
};

export interface StatusColorPreset {
  key: TrackingStatusColor;
  name: string;
  swatch: string;
  cell: string;
  pill: string;
  dot: string;
}

export const statusColorPresets: Record<TrackingStatusColor, StatusColorPreset> = {
  emerald: {
    key: 'emerald',
    name: 'Xanh lá',
    swatch: '#10B981',
    cell: 'bg-emerald-100 text-emerald-950 hover:bg-emerald-200/80 border-emerald-300',
    pill: 'bg-emerald-100 text-emerald-900 border-emerald-300',
    dot: 'bg-emerald-600',
  },
  teal: {
    key: 'teal',
    name: 'Xanh ngọc',
    swatch: '#14B8A6',
    cell: 'bg-teal-100 text-teal-950 hover:bg-teal-200/80 border-teal-300',
    pill: 'bg-teal-100 text-teal-900 border-teal-300',
    dot: 'bg-teal-600',
  },
  sky: {
    key: 'sky',
    name: 'Xanh da trời',
    swatch: '#0EA5E9',
    cell: 'bg-sky-100 text-sky-950 hover:bg-sky-200/80 border-sky-300',
    pill: 'bg-sky-100 text-sky-900 border-sky-300',
    dot: 'bg-sky-600',
  },
  blue: {
    key: 'blue',
    name: 'Xanh dương',
    swatch: '#3B82F6',
    cell: 'bg-blue-100 text-blue-950 hover:bg-blue-200/80 border-blue-300',
    pill: 'bg-blue-100 text-blue-900 border-blue-300',
    dot: 'bg-blue-600',
  },
  indigo: {
    key: 'indigo',
    name: 'Chàm',
    swatch: '#6366F1',
    cell: 'bg-indigo-100 text-indigo-950 hover:bg-indigo-200/80 border-indigo-300',
    pill: 'bg-indigo-100 text-indigo-900 border-indigo-300',
    dot: 'bg-indigo-600',
  },
  violet: {
    key: 'violet',
    name: 'Tím',
    swatch: '#8B5CF6',
    cell: 'bg-violet-100 text-violet-950 hover:bg-violet-200/80 border-violet-300',
    pill: 'bg-violet-100 text-violet-900 border-violet-300',
    dot: 'bg-violet-600',
  },
  pink: {
    key: 'pink',
    name: 'Hồng',
    swatch: '#EC4899',
    cell: 'bg-pink-100 text-pink-950 hover:bg-pink-200/80 border-pink-300',
    pill: 'bg-pink-100 text-pink-900 border-pink-300',
    dot: 'bg-pink-600',
  },
  rose: {
    key: 'rose',
    name: 'Đỏ hồng',
    swatch: '#F43F5E',
    cell: 'bg-rose-100 text-rose-950 hover:bg-rose-200/80 border-rose-300',
    pill: 'bg-rose-100 text-rose-900 border-rose-300',
    dot: 'bg-rose-600',
  },
  orange: {
    key: 'orange',
    name: 'Cam',
    swatch: '#F97316',
    cell: 'bg-orange-100 text-orange-950 hover:bg-orange-200/80 border-orange-300',
    pill: 'bg-orange-100 text-orange-900 border-orange-300',
    dot: 'bg-orange-600',
  },
  amber: {
    key: 'amber',
    name: 'Vàng hổ phách',
    swatch: '#F59E0B',
    cell: 'bg-amber-100 text-amber-950 hover:bg-amber-200/80 border-amber-300',
    pill: 'bg-amber-100 text-amber-900 border-amber-300',
    dot: 'bg-amber-500',
  },
  lime: {
    key: 'lime',
    name: 'Xanh chanh',
    swatch: '#84CC16',
    cell: 'bg-lime-100 text-lime-950 hover:bg-lime-200/80 border-lime-300',
    pill: 'bg-lime-100 text-lime-900 border-lime-300',
    dot: 'bg-lime-600',
  },
  slate: {
    key: 'slate',
    name: 'Xám trung tính',
    swatch: '#64748B',
    cell: 'bg-slate-200 text-slate-800 hover:bg-slate-300/80 border-slate-300',
    pill: 'bg-slate-200 text-slate-800 border-slate-300',
    dot: 'bg-slate-500',
  },
};

export function getStatusColorPreset(color?: string | null): StatusColorPreset {
  if (color && color in statusColorPresets) {
    return statusColorPresets[color as TrackingStatusColor];
  }
  return statusColorPresets.slate;
}

export const fieldColorPalette = [
  { rowBg: 'bg-white', cellBg: 'bg-teal-50/70', hex: 'FFF0FDFA' },
  { rowBg: 'bg-slate-50/50', cellBg: 'bg-slate-100/90', hex: 'FFF1F5F9' },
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
