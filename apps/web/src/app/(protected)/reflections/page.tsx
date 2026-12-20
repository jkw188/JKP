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
  const canWrite = user.permissions.includes(Permission.ReflectionWrite);
  const canLinkActionPlan =
    canWrite &&
    user.permissions.includes(Permission.ActionPlanRead) &&
    user.permissions.includes(Permission.ActionPlanWrite);

  return (
    <ReflectionJournal
      key={user.userId}
      initialToday={today}
      timeZone={timeZone}
      canWrite={canWrite}
      canLinkActionPlan={canLinkActionPlan}
    />
  );
}
