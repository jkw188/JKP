import { calendarDateSchema, Permission, periodTypeSchema, planTrackingQuerySchema } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { PlanTracking } from './plan-tracking';

export const metadata: Metadata = { title: 'Plan Tracking' };

type SearchParams = { date?: string; type?: string; periodId?: string };

export default async function PlanTrackingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');
  const { date, type, periodId } = await searchParams;
  const { data: requestedDate } = calendarDateSchema.safeParse(date);
  const { data: periodType } = periodTypeSchema.safeParse(type);
  const { data: requestedPeriod } = planTrackingQuerySchema.safeParse({ periodId });

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Plan Tracking</h1>
      <PlanTracking key={`${periodType ?? ''}/${requestedPeriod?.periodId ?? ''}/${requestedDate ?? ''}`}
        requestedDate={requestedDate} requestedPeriod={periodType && requestedPeriod
          ? { type: periodType, id: requestedPeriod.periodId }
          : undefined}
        canWrite={user.permissions.includes(Permission.ActionPlanWrite)} />
    </>
  );
}
