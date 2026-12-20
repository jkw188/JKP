import { Permission, type PermissionCode } from '@jkp/contracts';
import type { Metadata } from 'next';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { DashboardBlocking } from './dashboard-blocking';
import { DashboardDailyActions } from './dashboard-daily-actions';
import { DashboardShortcuts, type ShortcutPageOption } from './dashboard-shortcuts';
import { DashboardTasks } from './dashboard-tasks';

export const metadata: Metadata = { title: 'Tổng quan' };

type ShortcutCandidate = ShortcutPageOption & { permissions?: PermissionCode[] };

const shortcutCandidates: ShortcutCandidate[] = [
  { href: '/performance-report', label: 'Báo cáo hiệu suất', group: 'Tổng quan', permissions: [Permission.AnalyticsRead] },
  { href: '/action-plan', label: 'Action Plan', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/daily', label: 'Daily', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/weekly', label: 'Weekly', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/monthly', label: 'Monthly', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/quarterly', label: 'Quarterly', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/yearly', label: 'Yearly', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/triennially', label: 'Triennially', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/task-assignments', label: 'Task Assignment', group: 'Công việc', permissions: [Permission.TaskAssignmentRead] },
  { href: '/quarter-projects', label: 'Dự án quý', group: 'Công việc', permissions: [Permission.QuarterProjectRead] },
  { href: '/projects', label: 'Dự án', group: 'Công việc', permissions: [Permission.ProjectRead] },
  { href: '/blocking', label: 'Thiết lập Blocking', group: 'Thời gian', permissions: [Permission.BlockingRead] },
  { href: '/block-catalog', label: 'Danh mục khối', group: 'Thời gian', permissions: [Permission.BlockingRead] },
  { href: '/pomodoro', label: 'Pomodoro', group: 'Thời gian', permissions: [Permission.PomodoroRead] },
  { href: '/learning/roadmaps', label: 'Lộ trình học tập', group: 'Học tập', permissions: [Permission.LearningRead] },
  { href: '/knowledge', label: 'Knowledge Backlog', group: 'Học tập', permissions: [Permission.KnowledgeRead] },
  { href: '/finance/overview', label: 'Tổng quan tài chính', group: 'Tài chính', permissions: [Permission.FinanceRead] },
  { href: '/finance/transactions', label: 'Nhật ký thu chi', group: 'Tài chính', permissions: [Permission.FinanceRead] },
  { href: '/reflections', label: 'Nhật ký cá nhân', group: 'Cá nhân', permissions: [Permission.ReflectionRead] },
  { href: '/account', label: 'Tài khoản', group: 'Cá nhân', permissions: [Permission.AccountRead] },
  { href: '/settings', label: 'Cài đặt cá nhân', group: 'Cá nhân' },
  { href: '/audit-events', label: 'Lịch sử thao tác', group: 'Quản trị' },
  { href: '/admin/feature-policies', label: 'Quản trị chức năng', group: 'Quản trị', permissions: [Permission.FeatureControlRead] },
];

export default async function DashboardPage() {
  const user = await requireSession();
  const has = (permission: PermissionCode) => user.permissions.includes(permission);

  const canReadBlocking = has(Permission.BlockingRead);
  const canWriteBlocking = has(Permission.BlockingWrite);
  const canReadTasks = has(Permission.TaskAssignmentRead);
  const canReadPlan = has(Permission.ActionPlanRead);
  const canUseActionLog = canReadPlan && has(Permission.ActionLogRead);
  const actionLogAccess = canUseActionLog ? await getActionLogAccess() : undefined;

  const availablePages: ShortcutPageOption[] = shortcutCandidates
    .filter(page => (
      page.href === '/audit-events'
        ? has(Permission.AuditReadOwn) || has(Permission.AuditReadSystem)
        : (page.permissions ?? []).every(has)
    ))
    .map(({ href, label, group }) => ({ href, label, group }));

  if (actionLogAccess?.canRead) {
    const actionPlanIdx = availablePages.findIndex(page => page.href === '/action-plan');
    const actionLogOption: ShortcutPageOption = { href: '/action-logs', label: 'Action Log', group: 'Kế hoạch 3 năm' };
    if (actionPlanIdx >= 0) availablePages.splice(actionPlanIdx + 1, 0, actionLogOption);
    else availablePages.push(actionLogOption);
  }

  const widgetCount = [canReadBlocking, canReadTasks, canReadPlan].filter(Boolean).length;
  const gridClass = widgetCount === 3
    ? 'grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-12 lg:grid-rows-[minmax(0,11fr)_minmax(0,10fr)]'
    : widgetCount === 2
      ? 'grid min-h-0 flex-1 grid-cols-1 gap-2.5 lg:grid-cols-2 lg:grid-rows-1'
      : 'grid min-h-0 flex-1 grid-cols-1 gap-2.5';

  return (
    <section className="flex h-full min-h-0 w-full flex-1 flex-col gap-2.5 lg:overflow-hidden">
      <DashboardShortcuts userId={user.userId} availablePages={availablePages} />

      {widgetCount > 0 ? (
        <div className={gridClass}>
          {canReadBlocking && (
            <div className={widgetCount === 3 ? 'min-h-0 lg:col-span-5' : 'min-h-0'}>
              <DashboardBlocking canWrite={canWriteBlocking} />
            </div>
          )}
          {canReadTasks && (
            <div className={widgetCount === 3 ? 'min-h-0 lg:col-span-7' : 'min-h-0'}>
              <DashboardTasks />
            </div>
          )}
          {canReadPlan && (
            <div className={widgetCount === 3 ? 'min-h-0 lg:col-span-12' : 'min-h-0'}>
              <DashboardDailyActions />
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-600">
          Tài khoản chưa có quyền xem Blocking, Task Assignment hoặc Daily Action.
        </p>
      )}
    </section>
  );
}
