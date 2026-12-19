import {
  calendarDateSchema,
  Permission,
  planTrackingQuerySchema,
  type PeriodType,
  type PlanScheduleDto,
} from '@jkp/contracts';
import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { authenticatedGet, requireSession } from '@/lib/session';
import { PlanTrackingMatrix } from './plan-tracking-matrix';

export type TrackingSearchParams = { date?: string; periodId?: string };

export async function renderTrackingSheetPage(
  periodType: PeriodType,
  searchParams: Promise<TrackingSearchParams>,
) {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');

  const [{ date, periodId }, schedule] = await Promise.all([
    searchParams,
    authenticatedGet<PlanScheduleDto>('/plan-periods/schedule').catch(error => {
      if (error instanceof ApiError && error.status === 401) redirect('/login');
      if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
      throw error;
    }),
  ]);

  const { data: requestedDate } = calendarDateSchema.safeParse(date);
  const { data: requestedPeriod } = planTrackingQuerySchema.safeParse({ periodId });

  return (
    <section className="workspace-page">
      <PlanTrackingMatrix
        key={`${periodType}/${requestedPeriod?.periodId ?? ''}/${requestedDate ?? ''}`}
        periodType={periodType}
        canWrite={user.permissions.includes(Permission.ActionPlanWrite)}
        initialSchedule={schedule}
        requestedDate={requestedDate}
        requestedPeriodId={requestedPeriod?.periodId}
      />
    </section>
  );
}
