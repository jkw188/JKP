import { calendarDateSchema, Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { PlanTracking } from './plan-tracking';

export const metadata: Metadata = { title: 'Plan Tracking' };

export default async function PlanTrackingPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');
  const { data: requestedDate } = calendarDateSchema.safeParse((await searchParams).date);

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Plan Tracking</h1>
      <PlanTracking key={requestedDate} requestedDate={requestedDate}
        canWrite={user.permissions.includes(Permission.ActionPlanWrite)} />
    </>
  );
}
