import { Permission } from '@jkp/contracts';
import { BookHeart, BookOpen, CalendarDays, CalendarRange, ClipboardList, Clock, FolderKanban, History, LayoutDashboard, LibraryBig, ListChecks, NotebookPen, Settings, SlidersHorizontal, Timer, UserRound, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Brand } from '@/components/brand';
import { getActionLogAccess } from '@/lib/feature-access';
import { requireSession } from '@/lib/session';
import { ActionLogMenu } from './action-log-menu';
import { LogoutButton } from './logout-button';
import { MenuLink } from './menu-link';
import { NotificationInbox } from './notification-inbox';

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const user = await requireSession();
  const canUseActionLog = user.permissions.includes(Permission.ActionPlanRead) && user.permissions.includes(Permission.ActionLogRead);
  const actionLogAccess = canUseActionLog ? await getActionLogAccess() : undefined;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[226px_1fr]">
      <aside className="border-b border-slate-200 bg-white p-5 md:border-b-0 md:border-r">
        <Brand />
        <nav aria-label="Điều hướng chính" className="mt-6 flex flex-wrap gap-1 md:mt-10 md:flex-col">
          <MenuLink href="/dashboard"><LayoutDashboard size={17} aria-hidden="true" /> Tổng quan</MenuLink>
          {user.permissions.includes(Permission.ActionPlanRead) && (
            <>
              <MenuLink href="/action-plan"><ClipboardList size={17} aria-hidden="true" /> Action Plan</MenuLink>
              {actionLogAccess && <ActionLogMenu initialAccess={actionLogAccess} />}
              <MenuLink href="/plan-tracking"><ListChecks size={17} aria-hidden="true" /> Plan Tracking</MenuLink>
            </>
          )}
          {user.permissions.includes(Permission.QuarterProjectRead) && (
            <MenuLink href="/quarter-projects"><CalendarRange size={17} aria-hidden="true" /> Dự án quý</MenuLink>
          )}
          {user.permissions.includes(Permission.ProjectRead) && (
            <MenuLink href="/projects"><FolderKanban size={17} aria-hidden="true" /> Dự án</MenuLink>
          )}
          {user.permissions.includes(Permission.LearningRead) && (
            <MenuLink href="/learning/roadmaps"><BookOpen size={17} aria-hidden="true" /> Lộ trình học tập</MenuLink>
          )}
          {user.permissions.includes(Permission.KnowledgeRead) && (
            <MenuLink href="/knowledge"><LibraryBig size={17} aria-hidden="true" /> Knowledge Backlog</MenuLink>
          )}
          {user.permissions.includes(Permission.FinanceRead) && (
            <>
              <MenuLink href="/finance/overview"><Wallet size={17} aria-hidden="true" /> Tổng quan tài chính</MenuLink>
              <MenuLink href="/finance/transactions"><NotebookPen size={17} aria-hidden="true" /> Nhật ký thu chi</MenuLink>
            </>
          )}
          {user.permissions.includes(Permission.ReflectionRead) && (
            <MenuLink href="/reflections"><BookHeart size={17} aria-hidden="true" /> Nhật ký cá nhân</MenuLink>
          )}
          {user.permissions.includes(Permission.TaskAssignmentRead) && (
            <MenuLink href="/task-assignments"><ClipboardList size={17} aria-hidden="true" /> Task Assignment</MenuLink>
          )}
          {user.permissions.includes(Permission.TimetableRead) && (
            <MenuLink href="/timetable"><CalendarDays size={17} aria-hidden="true" /> Thời khóa biểu</MenuLink>
          )}
          {user.permissions.includes(Permission.BlockingRead) && (
            <MenuLink href="/blocking"><Clock size={17} aria-hidden="true" /> Thiết lập Blocking</MenuLink>
          )}
          {user.permissions.includes(Permission.PomodoroRead) && (
            <MenuLink href="/pomodoro"><Timer size={17} aria-hidden="true" /> Pomodoro</MenuLink>
          )}
          {user.permissions.includes(Permission.AccountRead) && (
            <MenuLink href="/account"><UserRound size={17} aria-hidden="true" /> Tài khoản</MenuLink>
          )}
          {(user.permissions.includes(Permission.AuditReadOwn) || user.permissions.includes(Permission.AuditReadSystem)) && (
            <MenuLink href="/audit-events"><History size={17} aria-hidden="true" /> Lịch sử thao tác</MenuLink>
          )}
          {user.permissions.includes(Permission.FeatureControlRead) && (
            <MenuLink href="/admin/feature-policies"><SlidersHorizontal size={17} aria-hidden="true" /> Quản trị chức năng</MenuLink>
          )}
          <MenuLink href="/settings"><Settings size={17} aria-hidden="true" /> Cài đặt cá nhân</MenuLink>
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="relative flex min-h-17 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 sm:px-9">
          <span className="text-sm font-semibold">{user.displayName}</span>
          <div className="flex flex-wrap items-center gap-3">
            {user.permissions.includes(Permission.TaskAssignmentRead) && <NotificationInbox key={user.userId} />}
            <LogoutButton />
          </div>
        </header>
        <main className="mx-auto max-w-220 px-5 py-10 has-[.finance-overview-page]:max-w-320 has-[.finance-transactions-page]:max-w-320 has-[.knowledge-list-page]:max-w-320 has-[.timetable-page]:max-w-[100rem] sm:px-9">{children}</main>
      </div>
    </div>
  );
}
