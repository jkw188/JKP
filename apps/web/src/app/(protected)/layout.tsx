import { Permission, type PermissionCode } from '@jkp/contracts';
import {
  BarChart3, BookHeart, BookOpen, Calendar, CalendarCheck, CalendarClock, CalendarDays, CalendarRange, ClipboardList, Clock,
  FolderKanban, History, LibraryBig, NotebookPen, Settings, SlidersHorizontal, Tags, Target, Timer,
  UserRound, Wallet, type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BrandWordmark } from '@/components/brand';
import { getActionLogAccess } from '@/lib/feature-access';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { RailIcon } from './rail-icon';
import { ActionLogMenu } from './action-log-menu';
import { HeaderPipButton } from './header-pip-button';
import { HeaderUserMenu } from './header-user-menu';
import { MenuLink } from './menu-link';
import { NotificationInbox } from './notification-inbox';
import { PageSearch, type SearchPage } from './page-search';
import { PomodoroProvider } from './pomodoro/pomodoro-provider';
import { WorkspaceContent } from './workspace-content';
import { MobileRailToggle, WorkspaceNavigation } from './workspace-navigation';

type Page = SearchPage & { icon?: LucideIcon; permissions?: PermissionCode[] };

const menuGroups = [
  { id: 'plan', label: 'Kế hoạch 3 năm', paths: [
    '/action-plan',
    '/plan-tracking/daily',
    '/plan-tracking/weekly',
    '/plan-tracking/monthly',
    '/plan-tracking/quarterly',
    '/plan-tracking/yearly',
    '/plan-tracking/triennially',
  ] },
  { id: 'work', label: 'Công việc', paths: [
    '/task-assignments', '/quarter-projects', '/projects', '/performance-report',
  ] },
  { id: 'time', label: 'Thời gian', paths: ['/blocking', '/block-catalog', '/pomodoro'] },
  { id: 'learning', label: 'Học tập', paths: ['/learning/roadmaps', '/knowledge'] },
  { id: 'finance', label: 'Tài chính', paths: ['/finance/overview', '/finance/transactions'] },
  { id: 'personal', label: 'Cá nhân', paths: ['/reflections', '/account', '/settings'] },
  { id: 'admin', label: 'Quản trị', paths: ['/audit-events', '/admin/feature-policies'] },
] as const;

const pages: Page[] = [
  { href: '/performance-report', label: 'Báo cáo hiệu suất', icon: BarChart3, permissions: [Permission.AnalyticsRead], keywords: 'báo cáo hiệu suất analytics report thống kê' },
  { href: '/action-plan', label: 'Action Plan', icon: ClipboardList, permissions: [Permission.ActionPlanRead], keywords: 'kế hoạch 3 năm cấu hình excel' },
  { href: '/plan-tracking/daily', label: 'Daily', icon: CalendarCheck, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking theo ngày đánh dấu' },
  { href: '/plan-tracking/weekly', label: 'Weekly', icon: CalendarDays, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking theo tuần đánh dấu' },
  { href: '/plan-tracking/monthly', label: 'Monthly', icon: Calendar, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking theo tháng đánh dấu' },
  { href: '/plan-tracking/quarterly', label: 'Quarterly', icon: CalendarRange, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking theo quý đánh dấu' },
  { href: '/plan-tracking/yearly', label: 'Yearly', icon: CalendarClock, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking theo năm đánh dấu' },
  { href: '/plan-tracking/triennially', label: 'Triennially', icon: Target, permissions: [Permission.ActionPlanRead], keywords: 'plan tracking 3 năm đánh dấu' },
  { href: '/quarter-projects', label: 'Dự án quý', icon: CalendarRange, permissions: [Permission.QuarterProjectRead] },
  { href: '/projects', label: 'Dự án', icon: FolderKanban, permissions: [Permission.ProjectRead] },
  { href: '/learning/roadmaps', label: 'Lộ trình học tập', icon: BookOpen, permissions: [Permission.LearningRead] },
  { href: '/knowledge', label: 'Knowledge Backlog', icon: LibraryBig, permissions: [Permission.KnowledgeRead], keywords: 'kiến thức' },
  { href: '/finance/overview', label: 'Tổng quan tài chính', icon: Wallet, permissions: [Permission.FinanceRead] },
  { href: '/finance/transactions', label: 'Nhật ký thu chi', icon: NotebookPen, permissions: [Permission.FinanceRead] },
  { href: '/reflections', label: 'Nhật ký cá nhân', icon: BookHeart, permissions: [Permission.ReflectionRead] },
  { href: '/task-assignments', label: 'Task Assignment', icon: ClipboardList, permissions: [Permission.TaskAssignmentRead], keywords: 'công việc ưu tiên' },
  { href: '/blocking', label: 'Thiết lập Blocking', icon: Clock, permissions: [Permission.BlockingRead], keywords: 'khung giờ batching' },
  { href: '/block-catalog', label: 'Danh mục khối', icon: Tags, permissions: [Permission.BlockingRead], keywords: 'nhãn block blocking' },
  { href: '/pomodoro', label: 'Pomodoro', icon: Timer, permissions: [Permission.PomodoroRead] },
  { href: '/account', label: 'Tài khoản', icon: UserRound, permissions: [Permission.AccountRead] },
  { href: '/audit-events', label: 'Lịch sử thao tác', icon: History },
  { href: '/admin/feature-policies', label: 'Quản trị chức năng', icon: SlidersHorizontal, permissions: [Permission.FeatureControlRead] },
  { href: '/settings', label: 'Cài đặt cá nhân', icon: Settings },
  { href: '/quarter-projects/new', label: 'Tạo dự án quý', permissions: [Permission.QuarterProjectRead, Permission.QuarterProjectWrite] },
  { href: '/projects/new', label: 'Tạo dự án', permissions: [Permission.ProjectRead, Permission.ProjectWrite] },
  { href: '/knowledge/technologies', label: 'Danh mục công nghệ', permissions: [Permission.KnowledgeRead] },
  { href: '/knowledge/new', label: 'Tạo mục kiến thức', permissions: [Permission.KnowledgeRead, Permission.KnowledgeWrite] },
];

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await requireSession();
  const has = (permission: PermissionCode) => user.permissions.includes(permission);
  const canUseActionLog = has(Permission.ActionPlanRead) && has(Permission.ActionLogRead);
  const [actionLogAccess, preferences] = await Promise.all([
    canUseActionLog ? getActionLogAccess() : undefined,
    has(Permission.PomodoroRead) ? getEffectivePreferences() : undefined,
  ]);
  const visiblePages = pages.filter(page =>
    page.href === '/audit-events'
      ? has(Permission.AuditReadOwn) || has(Permission.AuditReadSystem)
      : (page.permissions ?? []).every(has),
  );
  const searchPages: SearchPage[] = visiblePages.map(({ href, label, keywords }) => ({ href, label, keywords }));
  if (actionLogAccess?.canRead) searchPages.push({ href: '/action-logs', label: 'Action Log', keywords: 'nhật ký action' });
  const linksByPath = new Map(visiblePages.map(page => [page.href, page]));
  const groups = menuGroups.flatMap(({ id, label, paths }) => {
    const groupPages = paths.flatMap(path => {
      const page = linksByPath.get(path);
      return page ? [page] : [];
    });
    if (!groupPages.length) return [];
    return [{
      id,
      label,
      icon: <RailIcon name={id} />,
      hrefs: [...groupPages.map(page => page.href), ...(id === 'plan' && actionLogAccess ? ['/action-logs'] : [])],
      links: groupPages.map(({ href, label, icon: Icon }) => (
        <div key={href} className="contents">
          <MenuLink href={href}>{Icon && <Icon size={15} aria-hidden="true" />} {label}</MenuLink>
          {href === '/action-plan' && actionLogAccess && <ActionLogMenu initialAccess={actionLogAccess} />}
        </div>
      )),
    }];
  });

  const shell = (
    <div className="workspace-shell jkp-workspace grid h-dvh grid-rows-[var(--header-h)_minmax(0,1fr)] overflow-hidden bg-[#282f49] md:grid-cols-[var(--rail-w)_minmax(0,1fr)]">
      <WorkspaceNavigation groups={groups} />
      <header className="top-header md:col-start-2 md:row-start-1">
        <div className="flex min-w-0 items-center gap-3">
          <MobileRailToggle />
          <Link href="/dashboard" title="Về Tổng quan" className="header-brand">
            <BrandWordmark showSub />
          </Link>
        </div>

        <div className="pointer-events-auto absolute left-1/2 hidden -translate-x-1/2 md:block">
          <PageSearch pages={searchPages} />
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <HeaderPipButton />
          {has(Permission.TaskAssignmentRead) && <NotificationInbox key={user.userId} />}
          <HeaderUserMenu displayName={user.displayName} avatarVersion={user.avatarVersion} canViewAccount={has(Permission.AccountRead)} />
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-col md:col-start-2 md:row-start-2">
        <WorkspaceContent>{children}</WorkspaceContent>
      </div>
    </div>
  );

  if (!preferences) return shell;
  return (
    <PomodoroProvider accountId={user.userId} canWrite={has(Permission.PomodoroWrite)} preferences={preferences}>
      {shell}
    </PomodoroProvider>
  );
}
