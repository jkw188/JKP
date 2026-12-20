import 'server-only';
import { Permission, type ActionLogRegistration } from '@jkp/contracts';
import { notFound, redirect } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { getActionLogAccess } from '@/lib/feature-access';
import { authenticatedGet, requireSession } from '@/lib/session';

export async function requireLogAccess() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.ActionPlanRead) || !permissions.includes(Permission.ActionLogRead)) {
    redirect('/access-denied');
  }
  return getActionLogAccess();
}

export function logGet<T>(path: string) {
  return authenticatedGet<T>(path).catch(error => {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/login');
      if (error.code === 'FEATURE_DISABLED') redirect('/action-logs');
      if (error.status === 403) redirect('/access-denied');
      if (error.status === 404) notFound();
    }
    throw error;
  });
}

export async function getLogRegistrations() {
  const { items } = await logGet<{ items: ActionLogRegistration[] }>('/action-logs/registrations');
  return items;
}
