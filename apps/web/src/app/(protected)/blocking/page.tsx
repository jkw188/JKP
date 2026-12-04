import { blockingWeekdaySchema, minutesPerDay, Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { BlockingSettings } from './blocking-settings';

export const metadata: Metadata = { title: 'Thiết lập Blocking' };

export default async function BlockingPage({
  searchParams,
}: { searchParams: Promise<{ weekday?: string | string[]; slot?: string | string[] }> }) {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.BlockingRead)) redirect('/access-denied');

  const { weekday, slot } = await searchParams;
  const initialWeekday = blockingWeekdaySchema.safeParse(
    typeof weekday === 'string' && /^[1-7]$/.test(weekday) ? Number(weekday) : undefined,
  ).data;
  const start = typeof slot === 'string' && /^\d{1,4}$/.test(slot) ? Number(slot) : minutesPerDay;
  return <BlockingSettings key={`${initialWeekday}:${start}`} canWrite={permissions.includes(Permission.BlockingWrite)}
    initialWeekday={initialWeekday} initialSlot={start < minutesPerDay ? start : undefined} />;
}
