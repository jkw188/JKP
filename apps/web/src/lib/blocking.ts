import type { BlockingWeekday } from '@jkp/contracts';
import { z } from 'zod';

export const clockTimeInputSchema = z.string()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Nhập giờ theo dạng HH:mm.')
  .transform(value => {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
  });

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
