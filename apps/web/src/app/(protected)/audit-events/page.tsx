import { Permission, type AuditListDto, type AuditScope } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ApiError, apiMessage } from '@/lib/api';
import { authenticatedGet, getEffectivePreferences, requireSession } from '@/lib/session';
import { AuditHistory } from './audit-history';

export const metadata: Metadata = { title: 'Lịch sử thao tác' };

export default async function AuditEventsPage() {
  const { permissions, userId } = await requireSession();
  const scopes: AuditScope[] = [];
  if (permissions.includes(Permission.AuditReadOwn)) scopes.push('OWN');
  if (permissions.includes(Permission.AuditReadSystem)) scopes.push('SYSTEM');
  if (!scopes.length) redirect('/access-denied');

  const { timeZone } = await getEffectivePreferences();
  let initialPage: AuditListDto | undefined;
  let initialError: string | undefined;
  try {
    initialPage = await authenticatedGet<AuditListDto>(`/audit-events?scope=${scopes[0]}&pageSize=6`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
    initialError = apiMessage(error);
  }

  return (
    <section className="workspace-page">
      <AuditHistory key={userId} scopes={scopes} timeZone={timeZone} initialPage={initialPage} initialError={initialError} />
    </section>
  );
}
