import { calendarDateFormatter, Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { ReflectionJournal } from './reflection-journal';

export const metadata: Metadata = { title: 'Nhật ký cá nhân' };

export default async function ReflectionsPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ReflectionRead)) redirect('/access-denied');
  const { timeZone } = await getEffectivePreferences();
  const today = calendarDateFormatter(timeZone)(new Date());
  return <ReflectionJournal key={user.userId} initialToday={today} timeZone={timeZone}
    canWrite={user.permissions.includes(Permission.ReflectionWrite)} />;
}
