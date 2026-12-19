import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { DashboardBlocking } from './dashboard-blocking';
import { DashboardPeriodReport } from './dashboard-period-report';

export const metadata: Metadata = { title: 'Tổng quan' };

export default async function DashboardPage() {
  const user = await requireSession();
  const canReadPlan = user.permissions.includes(Permission.ActionPlanRead);
  const canReadReport = user.permissions.includes(Permission.AnalyticsRead);
  const canReadBlocking = user.permissions.includes(Permission.BlockingRead);
  const logAccess = canReadReport && canReadPlan && user.permissions.includes(Permission.ActionLogRead)
    ? await getActionLogAccess() : undefined;
  return (
    <section className="workspace-page">
      {canReadBlocking || canReadReport ? <WorkspaceTabs key={user.userId} label="Mục tổng quan" tabs={[
        ...(canReadBlocking ? [{ id: 'blocking', label: 'Blocking', content: <DashboardBlocking canWrite={user.permissions.includes(Permission.BlockingWrite)} /> }] : []),
        ...(canReadReport ? [{ id: 'report', label: 'Báo cáo hiệu suất',
          content: <DashboardPeriodReport canReadPlan={canReadPlan} canReadLogs={logAccess?.canRead ?? false} /> }] : []),
      ]} /> : <p className="text-sm text-slate-600">Tài khoản chưa có quyền xem Blocking hoặc báo cáo hiệu suất.</p>}
    </section>
  );
}
