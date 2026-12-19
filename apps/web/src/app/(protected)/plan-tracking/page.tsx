import { calendarDateSchema, Permission, periodTypeSchema, planTrackingQuerySchema } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { periodSheetMeta } from '@/lib/action-management';
import { requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Plan Tracking' };

type SearchParams = { date?: string; type?: string; periodId?: string };

export default async function PlanTrackingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');

  const { date, type, periodId } = await searchParams;
  const { data: requestedDate } = calendarDateSchema.safeParse(date);
  const { data: periodType } = periodTypeSchema.safeParse(type);
  const { data: requestedPeriod } = planTrackingQuerySchema.safeParse({ periodId });

  const targetType = periodType ?? 'DAY';
  const params = new URLSearchParams();
  if (requestedDate) params.set('date', requestedDate);
  if (requestedPeriod) params.set('periodId', requestedPeriod.periodId);

  const query = params.toString();
  redirect(`${periodSheetMeta[targetType].href}${query ? `?${query}` : ''}`);
}
