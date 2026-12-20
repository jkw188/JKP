import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { DashboardPeriodReport } from '../dashboard/dashboard-period-report';

export const metadata: Metadata = { title: 'Báo cáo hiệu suất' };

export default async function PerformanceReportPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.AnalyticsRead)) redirect('/access-denied');

  const canReadPlan = user.permissions.includes(Permission.ActionPlanRead);
  const logAccess = canReadPlan && user.permissions.includes(Permission.ActionLogRead)
    ? await getActionLogAccess()
    : undefined;

  return (
    <section className="workspace-page">
      <DashboardPeriodReport canReadPlan={canReadPlan} canReadLogs={logAccess?.canRead ?? false} />
    </section>
  );
}
