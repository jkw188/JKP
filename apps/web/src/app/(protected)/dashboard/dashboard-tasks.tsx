'use client';

import {
  taskPriorityGroupSchema,
  type TaskAssignmentDto,
  type TaskAssignmentPage,
  type TaskAssignmentSummary,
  type TaskPriorityGroup,
} from '@jkp/contracts';
import { CalendarClock, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const MAX_VISIBLE_TASKS = 6;
const GROUP_FETCH_SIZE = 6;

const priorityOrder: Record<TaskPriorityGroup, number> = {
  IMPORTANT_URGENT: 0,
  IMPORTANT_NOT_URGENT: 1,
  URGENT_NOT_IMPORTANT: 2,
  NOT_IMPORTANT_NOT_URGENT: 3,
};

const priorityMeta: Record<TaskPriorityGroup, { label: string; badge: string }> = {
  IMPORTANT_URGENT: {
    label: 'Quan trọng & gấp',
    badge: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  IMPORTANT_NOT_URGENT: {
    label: 'Quan trọng chưa gấp',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  URGENT_NOT_IMPORTANT: {
    label: 'Gấp ít quan trọng',
    badge: 'border-sky-200 bg-sky-50 text-sky-800',
  },
  NOT_IMPORTANT_NOT_URGENT: {
    label: 'Ít quan trọng',
    badge: 'border-slate-200 bg-slate-100 text-slate-700',
  },
};

type TaskOverview = {
  summary: TaskAssignmentSummary;
  items: TaskAssignmentDto[];
};

type LoadResult = { data: TaskOverview } | { error: unknown };

function formatDueDate(date: string) {
  return date.split('-').reverse().join('/');
}

function compareTasks(a: TaskAssignmentDto, b: TaskAssignmentDto) {
  const rankDiff = priorityOrder[a.priorityGroup] - priorityOrder[b.priorityGroup];
  if (rankDiff !== 0) return rankDiff;
  if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
  if (a.dueDate) return -1;
  if (b.dueDate) return 1;
  return 0;
}

export function DashboardTasks() {
  const router = useRouter();
  const [result, setResult] = useState<LoadResult>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const [summary, ...pages] = await Promise.all([
          api<TaskAssignmentSummary>('/task-assignments/summary', { signal }),
          ...taskPriorityGroupSchema.options.map(priorityGroup =>
            api<TaskAssignmentPage>(
              `/task-assignments?priorityGroup=${priorityGroup}&pageSize=${GROUP_FETCH_SIZE}`,
              { signal },
            )),
        ]);
        if (signal.aborted) return;
        const items = pages
          .flatMap(page => page.items)
          .sort(compareTasks)
          .slice(0, MAX_VISIBLE_TASKS);
        setResult({ data: { summary, items } });
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        setResult({ error });
      }
    }

    void load();
    return () => controller.abort();
  }, [attempt, router]);

  return (
    <section aria-labelledby="dashboard-tasks-title" className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <ClipboardList size={15} aria-hidden="true" className="text-teal-700" />
          <h2 id="dashboard-tasks-title" className="text-sm font-semibold text-slate-900">Task Assignment</h2>
          {result && 'data' in result && (
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                {result.data.summary.totalOpen} đang mở
              </span>
              {result.data.summary.overdueOpen > 0 && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 font-medium text-rose-700">
                  {result.data.summary.overdueOpen} quá hạn
                </span>
              )}
            </div>
          )}
        </div>
        <ButtonLink
          href="/task-assignments"
          variant="outline"
          className="min-h-7 px-2.5 py-0.5 text-xs"
        >
          Chi tiết
        </ButtonLink>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3" aria-live="polite">
        {!result && <p className="text-xs text-slate-600">Đang tải danh sách task…</p>}

        {result && 'error' in result && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-xs text-red-700">{apiMessage(result.error)}</p>
            {!(result.error instanceof ApiError && (result.error.status === 401 || result.error.status === 403)) && (
              <Button
                type="button"
                variant="outline"
                className="min-h-7 px-2.5 text-xs"
                onClick={() => {
                  setResult(undefined);
                  setAttempt(previous => previous + 1);
                }}
              >
                Thử lại
              </Button>
            )}
          </div>
        )}

        {result && 'data' in result && (
          result.data.items.length === 0 ? (
            <p className="text-xs text-slate-600">Không có task nào đang mở.</p>
          ) : (
            <div className="space-y-1.5">
              <ul className="divide-y divide-slate-100">
                {result.data.items.map(task => {
                  const meta = priorityMeta[task.priorityGroup];
                  const isOverdue = Boolean(task.dueDate && task.dueDate < result.data.summary.asOfDate);
                  const isToday = Boolean(task.dueDate && task.dueDate === result.data.summary.asOfDate);

                  return (
                    <li key={task.id} className="py-1 first:pt-0 last:pb-0">
                      <Link
                        href={`/task-assignments?taskId=${task.id}`}
                        className="group flex items-center gap-2 rounded-md px-1.5 py-1 -mx-1.5 transition-colors hover:bg-teal-50/60"
                      >
                        <span className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-900 group-hover:text-teal-900">
                          {task.title}
                        </span>
                        {task.dueDate && (
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums ${
                              isOverdue
                                ? 'font-semibold text-rose-700'
                                : isToday
                                  ? 'font-semibold text-amber-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            <CalendarClock size={11} aria-hidden="true" />
                            {formatDueDate(task.dueDate)}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>

              {result.data.summary.totalOpen > result.data.items.length && (
                <p className="border-t border-slate-100 pt-1.5 text-[11px] text-slate-500">
                  Hiển thị {result.data.items.length} / {result.data.summary.totalOpen} task ưu tiên cao nhất.{' '}
                  <Link href="/task-assignments" className="font-semibold text-teal-800 hover:underline">
                    Xem tất cả
                  </Link>
                </p>
              )}
            </div>
          )
        )}
      </div>
    </section>
  );
}
