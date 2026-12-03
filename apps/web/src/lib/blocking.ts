import type { BlockingWeekday } from '@jkp/contracts';

export const blockingWeekdayLabels: Record<BlockingWeekday, string> = {
  1: 'Thứ Hai',
  2: 'Thứ Ba',
  3: 'Thứ Tư',
  4: 'Thứ Năm',
  5: 'Thứ Sáu',
  6: 'Thứ Bảy',
  7: 'Chủ nhật',
};

export function formatBlockingTime(minute: number): string {
  const hours = Math.floor(minute / 60).toString().padStart(2, '0');
  return `${hours}:${(minute % 60).toString().padStart(2, '0')}`;
}
