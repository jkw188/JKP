import { Permission, type ActionLogRegistration, type ActionPlanDto, type Block, type PlanScheduleDto } from '@jkp/contracts';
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

  const canReadBlocks = user.permissions.includes(Permission.BlockingRead);
  const canWriteBlocks = user.permissions.includes(Permission.BlockingWrite);

  const [plan, schedule, blocks, logAccess] = await Promise.all([
    authenticatedGet<ActionPlanDto>('/action-plan').catch(handleAuthError),
    authenticatedGet<PlanScheduleDto>('/plan-periods/schedule').catch(handleAuthError),
    canReadBlocks ? authenticatedGet<Block[]>('/blocking/blocks').catch(() => []) : Promise.resolve([]),
    user.permissions.includes(Permission.ActionLogRead) ? getActionLogAccess() : undefined,
  ]);
  const logActionIds = logAccess?.canRead
    ? await authenticatedGet<{ items: ActionLogRegistration[] }>('/action-logs/registrations')
      .then(({ items }) => items.map(item => item.actionId))
      .catch(error => {
        if (error instanceof ApiError && error.code === 'FEATURE_DISABLED') return [];
        return handleAuthError(error);
      })
    : [];

  return (
    <section className="workspace-page">
      <ActionPlan
        initialPlan={plan}
        initialSchedule={schedule}
        initialBlocks={blocks}
        canWrite={user.permissions.includes(Permission.ActionPlanWrite)}
        canWriteBlocks={canWriteBlocks}
        canReadLogs={logAccess?.canRead ?? false}
        canWriteLogs={logAccess?.canWrite ?? false}
        logActionIds={logActionIds}
      />
    </section>
  );
}
