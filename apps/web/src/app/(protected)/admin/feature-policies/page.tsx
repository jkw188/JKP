import { Permission, type FeaturePolicy } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { ApiError, apiMessage } from '@/lib/api';
import { authenticatedGet, requireSession } from '@/lib/session';
import { FeaturePolicyEditor } from './feature-policy-editor';

export const metadata: Metadata = { title: 'Quản trị chức năng' };

export default async function FeaturePoliciesPage() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.FeatureControlRead)) redirect('/access-denied');

  let policies: FeaturePolicy[] = [];
  let errorMessage: string | undefined;
  try {
    ({ items: policies } = await authenticatedGet<{ items: FeaturePolicy[] }>('/admin/feature-policies'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
    errorMessage = apiMessage(error);
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight">Quản trị chức năng</h1>
        {permissions.includes(Permission.AuditReadSystem) && (
          <ButtonLink href="/audit-events" variant="outline">Lịch sử thao tác</ButtonLink>
        )}
      </div>
      {errorMessage ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-red-700">{errorMessage}</p>
          <a href="/admin/feature-policies" className="text-sm font-semibold text-teal-900 underline">Tải lại</a>
        </div>
      ) : policies.length ? (
        <ul className="space-y-4">
          {policies.map(policy => (
            <li key={policy.featureCode}>
              <FeaturePolicyEditor initialPolicy={policy} canWrite={permissions.includes(Permission.FeatureControlWrite)} />
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-600">Chưa có chức năng để cấu hình.</p>}
    </section>
  );
}
