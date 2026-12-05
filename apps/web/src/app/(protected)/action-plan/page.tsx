import { Permission, type ActionPlanDto } from '@jkp/contracts';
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

  const [plan, logAccess] = await Promise.all([
    authenticatedGet<ActionPlanDto>('/action-plan').catch(error => {
      if (error instanceof ApiError && error.status === 401) redirect('/login');
      if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
      throw error;
    }),
    user.permissions.includes(Permission.ActionLogRead) ? getActionLogAccess() : undefined,
  ]);

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Action Plan</h1>
      <ActionPlan initialPlan={plan} canWrite={user.permissions.includes(Permission.ActionPlanWrite)}
        canReadLogs={logAccess?.canRead ?? false} canWriteLogs={logAccess?.canWrite ?? false} />
    </>
  );
}
