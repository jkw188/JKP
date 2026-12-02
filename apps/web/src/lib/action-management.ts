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

export const statusLabels: Record<ActionStatus, string> = {
  NEW: 'Mới',
  PARTIAL: 'Một phần',
  FINISHED: 'Hoàn thành',
  REST: 'Nghỉ',
};

export function savePlan<T>(path: string, method: 'POST' | 'PATCH' | 'PUT', body: object) {
  return api<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
