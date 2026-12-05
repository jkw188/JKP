import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { DashboardBlocking } from './dashboard-blocking';
import { DashboardPeriodReport } from './dashboard-period-report';

export const metadata: Metadata = { title: 'Tổng quan' };

export default async function DashboardPage() {
  const user = await requireSession();
  const canReadPlan = user.permissions.includes(Permission.ActionPlanRead);
  const canReadReport = user.permissions.includes(Permission.AnalyticsRead);
  const logAccess = canReadReport && canReadPlan && user.permissions.includes(Permission.ActionLogRead)
    ? await getActionLogAccess() : undefined;
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
      <p className="mt-3 text-sm text-slate-700">Đang đăng nhập bằng {user.email}.</p>
      {user.permissions.includes(Permission.BlockingRead) && <DashboardBlocking key={user.userId} accountId={user.userId} />}
      <div className="mt-6">
        {canReadReport
          ? <DashboardPeriodReport key={user.userId} canReadPlan={canReadPlan} canReadLogs={logAccess?.canRead ?? false} />
          : <p className="text-sm text-slate-600">Bạn chưa có quyền xem báo cáo hiệu suất.</p>}
      </div>
    </section>
  );
}
