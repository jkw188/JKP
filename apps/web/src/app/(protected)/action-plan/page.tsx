import { Permission, type ActionPlanDto, type PlanScheduleDto } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { getActionLogAccess } from '@/lib/feature-access';
import { authenticatedGet, requireSession } from '@/lib/session';
import { ActionPlan } from './action-plan';

export const metadata: Metadata = { title: 'Action Plan' };

export default async function ActionPlanPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');

  const handleAuthError = (error: unknown): never => {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
    throw error;
  };

  const [plan, schedule, logAccess] = await Promise.all([
    authenticatedGet<ActionPlanDto>('/action-plan').catch(handleAuthError),
    authenticatedGet<PlanScheduleDto>('/plan-periods/schedule').catch(handleAuthError),
    user.permissions.includes(Permission.ActionLogRead) ? getActionLogAccess() : undefined,
  ]);

  return (
    <section className="workspace-page">
      <ActionPlan
        initialPlan={plan}
        initialSchedule={schedule}
        canWrite={user.permissions.includes(Permission.ActionPlanWrite)}
        canReadLogs={logAccess?.canRead ?? false}
        canWriteLogs={logAccess?.canWrite ?? false}
      />
    </section>
  );
}
