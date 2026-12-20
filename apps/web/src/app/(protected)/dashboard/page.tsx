import { Permission, type PermissionCode } from '@jkp/contracts';
import type { Metadata } from 'next';
import { getActionLogAccess } from '@/lib/feature-access';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { DashboardActivity } from './dashboard-activity';
import { DashboardBlocking } from './dashboard-blocking';
import { DashboardDailyActions } from './dashboard-daily-actions';
import { DashboardHero } from './dashboard-hero';
import { DashboardPomodoro } from './dashboard-pomodoro';
import { DashboardShortcuts, type ShortcutPageOption } from './dashboard-shortcuts';
import { DashboardTasks } from './dashboard-tasks';

export const metadata: Metadata = { title: 'Tổng quan' };

type ShortcutCandidate = ShortcutPageOption & { permissions?: PermissionCode[] };

const shortcutCandidates: ShortcutCandidate[] = [
  { href: '/performance-report', label: 'Báo cáo hiệu suất', group: 'Tổng quan', permissions: [Permission.AnalyticsRead] },
  { href: '/action-plan', label: 'Action Plan', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking/daily', label: 'Daily Tracking', group: 'Kế hoạch 3 năm', permissions: [Permission.ActionPlanRead] },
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
  const canReadPomodoro = has(Permission.PomodoroRead);
  const canViewAnalytics = has(Permission.AnalyticsRead);
  const canUseActionLog = canReadPlan && has(Permission.ActionLogRead);
  const [actionLogAccess, preferences] = await Promise.all([
    canUseActionLog ? getActionLogAccess() : undefined,
    getEffectivePreferences(),
  ]);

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

  return (
    <section className="dashboard-page mx-auto flex h-full min-h-0 w-full max-w-[1840px] flex-1 flex-col gap-3">
      <DashboardHero
        displayName={user.displayName}
        preferences={preferences}
        canReadPlan={canReadPlan}
        canReadPomodoro={canReadPomodoro}
        canReadTasks={canReadTasks}
      />

      <div className="dash-bento">
        {canReadPomodoro && (
          <div className="dash-area-timer">
            <DashboardPomodoro preferences={preferences} />
          </div>
        )}

        {canReadPlan && (
          <div className="dash-area-activity">
            <DashboardActivity timeZone={preferences.timeZone} canViewAnalytics={canViewAnalytics} />
          </div>
        )}

        <div className="dash-area-links">
          <DashboardShortcuts userId={user.userId} availablePages={availablePages} />
        </div>

        {canReadTasks && (
          <div className="dash-area-tasks">
            <DashboardTasks canWrite={has(Permission.TaskAssignmentWrite)} />
          </div>
        )}

        {(canReadBlocking || canReadPlan) && (
          <div className="dash-area-agenda">
            {canReadBlocking && <DashboardBlocking canWrite={canWriteBlocking} />}
            {canReadPlan && <DashboardDailyActions timeZone={preferences.timeZone} canWrite={has(Permission.ActionPlanWrite)} />}
          </div>
        )}
      </div>
    </section>
  );
}
