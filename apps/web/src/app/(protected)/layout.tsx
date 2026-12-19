import { Permission, type PermissionCode } from '@jkp/contracts';
import {
  BookHeart, BookOpen, CalendarRange, ClipboardList, Clock, FolderKanban, History,
  LayoutDashboard, LibraryBig, ListChecks, NotebookPen, Settings, SlidersHorizontal, Tags, Timer, UserRound, Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { ActionLogMenu } from './action-log-menu';
import { LogoutButton } from './logout-button';
import { MenuLink } from './menu-link';
import { NotificationInbox } from './notification-inbox';
import { PageSearch, type SearchPage } from './page-search';
import { PomodoroProvider } from './pomodoro/pomodoro-provider';
import { WorkspaceContent } from './workspace-content';
import { WorkspaceNavigation } from './workspace-navigation';

type Page = SearchPage & { icon?: LucideIcon; permissions?: PermissionCode[] };

const menuGroups = [
  { id: 'work', label: 'Công việc', icon: FolderKanban, paths: [
    '/action-plan', '/plan-tracking', '/task-assignments', '/quarter-projects', '/projects',
  ] },
  { id: 'time', label: 'Thời gian', icon: Clock, paths: ['/blocking', '/block-catalog', '/pomodoro'] },
  { id: 'learning', label: 'Học tập', icon: BookOpen, paths: ['/learning/roadmaps', '/knowledge'] },
  { id: 'finance', label: 'Tài chính', icon: Wallet, paths: ['/finance/overview', '/finance/transactions'] },
  { id: 'personal', label: 'Cá nhân', icon: UserRound, paths: ['/reflections', '/account', '/settings'] },
  { id: 'admin', label: 'Quản trị', icon: SlidersHorizontal, paths: ['/audit-events', '/admin/feature-policies'] },
];

const pages: Page[] = [
  { href: '/dashboard', label: 'Tổng quan', icon: LayoutDashboard, keywords: 'dashboard báo cáo' },
  { href: '/action-plan', label: 'Action Plan', icon: ClipboardList, permissions: [Permission.ActionPlanRead] },
  { href: '/plan-tracking', label: 'Plan Tracking', icon: ListChecks, permissions: [Permission.ActionPlanRead] },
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
  const actionLogAccess = canUseActionLog ? await getActionLogAccess() : undefined;
  const visiblePages = pages.filter(page => page.href === '/audit-events'
    ? has(Permission.AuditReadOwn) || has(Permission.AuditReadSystem)
    : (page.permissions ?? []).every(has));
  const searchPages: SearchPage[] = visiblePages.map(({ href, label, keywords }) => ({ href, label, keywords }));
  if (actionLogAccess?.canRead) searchPages.push({ href: '/action-logs', label: 'Action Log', keywords: 'nhật ký action' });
  if (actionLogAccess?.canRead && actionLogAccess.canWrite) searchPages.push({ href: '/action-logs/new', label: 'Ghi Action Log' });
  const linksByPath = new Map(visiblePages.map(page => [page.href, page]));
  const groups = menuGroups.flatMap(({ id, label, icon: GroupIcon, paths }) => {
    const groupPages = paths.flatMap(path => {
      const page = linksByPath.get(path);
      return page ? [page] : [];
    });
    if (!groupPages.length) return [];
    return [{
      id,
      label,
      icon: <GroupIcon size={17} aria-hidden="true" />,
      hrefs: [...groupPages.map(page => page.href), ...(id === 'work' && actionLogAccess ? ['/action-logs'] : [])],
      links: groupPages.map(({ href, label, icon: Icon }) => (
        <div key={href} className="contents">
          <MenuLink href={href}>{Icon && <Icon size={16} aria-hidden="true" />} {label}</MenuLink>
          {href === '/action-plan' && actionLogAccess && <ActionLogMenu initialAccess={actionLogAccess} />}
        </div>
      )),
    }];
  });

  const shell = (
    <div className="workspace-shell grid h-dvh grid-rows-[auto_minmax(0,1fr)] overflow-hidden md:grid-cols-[216px_minmax(0,1fr)] md:grid-rows-1">
      <WorkspaceNavigation groups={groups}
        home={<MenuLink href="/dashboard"><LayoutDashboard size={17} aria-hidden="true" /> Tổng quan</MenuLink>} />
      <div className="flex min-h-0 min-w-0 flex-col">
        <header className="relative flex min-h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 sm:px-6">
          <div className="w-full min-w-0 max-w-xs flex-1"><PageSearch pages={searchPages} /></div>
          <div className="ml-auto flex min-w-0 shrink-0 items-center gap-3">
            <span className="hidden max-w-44 truncate text-sm font-semibold sm:block" title={user.displayName}>{user.displayName}</span>
            {has(Permission.TaskAssignmentRead) && <NotificationInbox key={user.userId} />}
            <LogoutButton />
          </div>
        </header>
        <WorkspaceContent>{children}</WorkspaceContent>
      </div>
    </div>
  );

  if (!has(Permission.PomodoroRead)) return shell;
  return (
    <PomodoroProvider accountId={user.userId} canWrite={has(Permission.PomodoroWrite)}>
      {shell}
    </PomodoroProvider>
  );
}
