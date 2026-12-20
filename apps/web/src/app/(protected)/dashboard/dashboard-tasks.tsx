'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { CompletionCheckbox, useDashboardRevision } from './completion-checkbox';
import { Glyph } from '@/components/ui/glyph';
import {
  taskPriorityGroupSchema,
  type TaskAssignmentDto,
  type TaskAssignmentPage,
  type TaskAssignmentSummary,
  type TaskPriorityGroup,
} from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const MAX_VISIBLE_TASKS = 6;
const GROUP_FETCH_SIZE = 6;

const priorityOrder: Record<TaskPriorityGroup, number> = {
  IMPORTANT_URGENT: 0,
  IMPORTANT_NOT_URGENT: 1,
  URGENT_NOT_IMPORTANT: 2,
  NOT_IMPORTANT_NOT_URGENT: 3,
};

const priorityLabels: Record<TaskPriorityGroup, string> = {
  IMPORTANT_URGENT: 'Quan trọng & gấp',
  IMPORTANT_NOT_URGENT: 'Quan trọng chưa gấp',
  URGENT_NOT_IMPORTANT: 'Gấp ít quan trọng',
  NOT_IMPORTANT_NOT_URGENT: 'Ít quan trọng',
};

type TaskOverview = {
  summary: TaskAssignmentSummary;
  items: TaskAssignmentDto[];
};

type LoadResult = { data: TaskOverview } | { error: unknown };

function formatDueDate(date: string) {
  return date.split('-').slice(1).reverse().join('/');
}

function compareTasks(a: TaskAssignmentDto, b: TaskAssignmentDto) {
  const rankDiff = priorityOrder[a.priorityGroup] - priorityOrder[b.priorityGroup];
  if (rankDiff !== 0) return rankDiff;
  if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
  if (a.dueDate) return -1;
  if (b.dueDate) return 1;
  return 0;
}

export function DashboardTasks({ canWrite }: { canWrite: boolean }) {
  const revision = useDashboardRevision('task');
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
  }, [attempt, router, revision]);

  const page = useTablePage(result && 'data' in result ? result.data.items : [], { size: 4, label: 'task' });

  return (
    <section aria-labelledby="dashboard-tasks-title" className="flex h-full min-h-0 flex-col rounded-[4px] border border-[#94aed7]/13 bg-[#323954]">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3.5 pb-2 pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="dashboard-tasks-title" className="section-title-accent">Task Assignment</h2>
          {result && 'data' in result && (
            <div className="flex items-center gap-1.5 text-[11px]">
              {result.data.summary.overdueOpen > 0 && (
                <span className="rounded-[3px] bg-[#e76f78]/15 px-2 py-0.5 font-semibold text-[#e76f78]">
                  {result.data.summary.overdueOpen} quá hạn
                </span>
              )}
            </div>
          )}
        </div>
        <Link
          href="/task-assignments"
          title="Mở Task Assignment"
          aria-label="Mở Task Assignment"
          className="icon-action-btn"
        >
          <Glyph name="arrow" />
        </Link>
      </div>

      <div className="min-h-0 flex-1 px-3.5 pb-3 pt-1" aria-live="polite">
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
            <div className="flex min-h-full flex-col gap-1.5">
              <ul className="day-list grid-cols-1 sm:grid-cols-2">
                {page.rows.map(task => {
                  const isOverdue = Boolean(task.dueDate && task.dueDate < result.data.summary.asOfDate);
                  const isToday = Boolean(task.dueDate && task.dueDate === result.data.summary.asOfDate);

                  return (
                    <li className="row-item" key={task.id}>
                      <CompletionCheckbox label={task.title} disabled={!canWrite} target={{ kind: 'task', id: task.id }} />
                      <Link
                        href={`/task-assignments?taskId=${task.id}`}
                        title={priorityLabels[task.priorityGroup]}
                        className="group flex min-w-0 flex-1 items-center justify-between gap-2"
                      >
                        <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold text-[#f1f5fb] group-hover:text-white">
                          {task.title}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 font-mono text-[11px] tabular-nums ${
                            isOverdue
                              ? 'font-semibold text-[#e76f78]'
                              : isToday
                                ? 'font-semibold text-[#f0b860]'
                                : 'text-[#99a8c6]'
                          }`}
                        >
                          {task.dueDate ? (
                            <>
                              {formatDueDate(task.dueDate)}
                            </>
                          ) : (
                            '—'
                          )}
                        </span>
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
      {result && 'data' in result && page.footer}
    </section>
  );
}
