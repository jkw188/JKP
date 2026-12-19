'use client';

import {
  taskPriorityGroupSchema, type CompletedTaskAssignmentPage, type TaskAssignmentDto, type TaskAssignmentPage,
  type TaskAssignmentSummary, type TaskAssignmentUpdate, type TaskPriorityGroup,
} from '@jkp/contracts';
import { Columns4, LayoutGrid, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';
import { TaskAssignmentForm, TaskCreateRow, taskGroupLabels, type TaskEditor } from './task-assignment-form';

const taskPath = '/task-assignments';
const itemHeight = 68;
type GroupPage = TaskAssignmentPage & { priorityGroup: TaskPriorityGroup };
type Board = {
  summary: TaskAssignmentSummary;
  groups: GroupPage[];
  completed: CompletedTaskAssignmentPage;
  selectedTask?: TaskAssignmentDto;
};
type Pending = 'board' | 'write' | 'completed' | TaskPriorityGroup | null;
type BoardTab = 'tasks' | 'stats' | 'completed';
type LayoutMode = 'quadrants' | 'columns';

const tabs: { id: BoardTab; label: string }[] = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'stats', label: 'Thống kê' },
  { id: 'completed', label: 'Completed Tasks' },
];

const completedAtFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function formatDate(date: string) {
  return date.split('-').reverse().join('/');
}

function formatCompletedAt(iso: string) {
  return completedAtFormatter.format(new Date(iso));
}

function getGroup(priorityGroup: TaskPriorityGroup, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ priorityGroup });
  if (cursor) query.set('cursor', cursor);
  return api<TaskAssignmentPage>(`${taskPath}?${query}`, { signal });
}

function getCompleted(cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams();
  if (cursor) query.set('cursor', cursor);
  const qs = query.toString();
  return api<CompletedTaskAssignmentPage>(`${taskPath}/completed${qs ? `?${qs}` : ''}`, { signal });
}

async function getSelectedTask(taskId?: string, signal?: AbortSignal) {
  if (!taskId) return;
  try {
    return await api<TaskAssignmentDto>(`${taskPath}/${taskId}`, { signal });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
}

export function TaskAssignmentBoard({ canWrite, taskId }: { canWrite: boolean; taskId?: string }) {
  const [board, setBoard] = useState<Board>();
  const [pending, setPending] = useState<Pending>('board');
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState<BoardTab>('tasks');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('quadrants');
  const [pageSize, setPageSize] = useState(4);
  const listRef = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<TaskEditor>();
  const [creating, setCreating] = useState<TaskPriorityGroup | null>(null);
  const [menu, setMenu] = useState<{ task: TaskAssignmentDto; x: number; y: number } | null>(null);
  const [pages, setPages] = useState<Partial<Record<TaskPriorityGroup, number>>>({});
  const [dragging, setDragging] = useState<TaskAssignmentDto | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskPriorityGroup | null>(null);
  const editorTrigger = useRef<HTMLElement | null>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const missingTaskStatus = useRef<HTMLParagraphElement>(null);
  const appliedFocus = useRef(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [summary, groups, completed, selectedTask] = await Promise.all([
        api<TaskAssignmentSummary>(`${taskPath}/summary`, { signal }),
        Promise.all(taskPriorityGroupSchema.options.map(async priorityGroup => ({
          priorityGroup, ...await getGroup(priorityGroup, undefined, signal),
        }))),
        getCompleted(undefined, signal),
        getSelectedTask(taskId, signal),
      ]);
      if (signal?.aborted) return;
      setBoard({ summary, groups, completed, selectedTask });
      setLoadError('');
    } catch (error) {
      if (!signal?.aborted) setLoadError(`Không tải được bảng. ${apiMessage(error)}`);
    }
  }, [taskId]);

  useEffect(() => {
    const request = new AbortController();
    void refresh(request.signal).finally(() => {
      if (!request.signal.aborted) setPending(null);
    });
    return () => request.abort();
  }, [refresh]);

  useEffect(() => {
    if (!taskId || appliedFocus.current) return;
    const target = selectedRow.current ?? missingTaskStatus.current;
    if (!target) return;
    appliedFocus.current = true;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }, [activeTab, board, taskId]);

  async function reload() {
    setPending('board');
    setActionError('');
    await refresh();
    setPending(null);
  }

  async function loadMore({ priorityGroup, nextCursor }: GroupPage) {
    if (!nextCursor) return;
    setPending(priorityGroup);
    setActionError('');
    try {
      const page = await getGroup(priorityGroup, nextCursor);
      setBoard(current => current && {
        ...current,
        groups: current.groups.map(group => group.priorityGroup === priorityGroup
          ? { ...group, items: [...group.items, ...page.items], nextCursor: page.nextCursor }
          : group),
      });
    } catch (error) {
      setActionError(`Không tải thêm được nhóm ${taskGroupLabels[priorityGroup]}. ${apiMessage(error)}`);
    } finally {
      setPending(null);
    }
  }

  async function loadMoreCompleted() {
    const nextCursor = board?.completed.nextCursor;
    if (!nextCursor) return;
    setPending('completed');
    setActionError('');
    try {
      const page = await getCompleted(nextCursor);
      setBoard(current => current && {
        ...current,
        completed: {
          items: [...current.completed.items, ...page.items],
          nextCursor: page.nextCursor,
          total: page.total,
        },
      });
    } catch (error) {
      setActionError(`Không tải thêm được task đã hoàn thành. ${apiMessage(error)}`);
    } finally {
      setPending(null);
    }
  }

  function openEditor(next: TaskEditor, trigger?: HTMLElement | null) {
    setNotice('');
    setActionError('');
    editorTrigger.current = trigger ?? null;
    setCreating(null);
    setEditor(next);
  }

  function closeEditor() {
    setEditor(undefined);
    requestAnimationFrame(() => {
      const trigger = editorTrigger.current;
      if (trigger?.isConnected) trigger.focus();
    });
  }

  function startCreate(group: TaskPriorityGroup) {
    setNotice('');
    setActionError('');
    setMenu(null);
    setCreating(group);
  }

  async function write(path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', message: string, body?: TaskAssignmentUpdate) {
    setPending('write');
    setNotice('');
    setActionError('');
    try {
      await api<TaskAssignmentDto>(path, body ? {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      } : { method });
      if (editor) setEditor(undefined);
      setCreating(null);
      setNotice(message);
      await refresh();
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 409 || error.status === 404) {
        await refresh();
      }
      throw error;
    } finally {
      setPending(null);
    }
  }

  async function complete(task: TaskAssignmentDto) {
    try {
      await write(`${taskPath}/${task.id}/completion`, 'PUT', 'Đã hoàn thành task.');
    } catch (error) {
      setActionError(apiMessage(error));
    }
  }

  async function restore(task: TaskAssignmentDto) {
    try {
      await write(`${taskPath}/${task.id}/completion`, 'DELETE', 'Đã khôi phục task.');
    } catch (error) {
      setActionError(apiMessage(error));
    }
  }

  async function remove(task: TaskAssignmentDto) {
    if (!window.confirm(`Xóa task "${task.title}"?`)) return;
    try {
      await write(`${taskPath}/${task.id}`, 'DELETE', 'Đã xóa task.');
    } catch (error) {
      setActionError(apiMessage(error));
    }
  }

  async function moveTask(task: TaskAssignmentDto, priorityGroup: TaskPriorityGroup) {
    if (task.priorityGroup === priorityGroup) return;
    try {
      await write(`${taskPath}/${task.id}`, 'PATCH', 'Đã chuyển nhóm.', { priorityGroup });
    } catch (error) {
      setActionError(apiMessage(error));
    }
  }

  async function nextPage(group: GroupPage, current: number) {
    if ((current + 1) * pageSize >= group.items.length) await loadMore(group);
    setPages(value => ({ ...value, [group.priorityGroup]: current + 1 }));
  }

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const boardReady = Boolean(board);
  useEffect(() => {
    if (activeTab !== 'tasks') return;
    const element = listRef.current;
    if (!element) return;
    const updateSize = () => setPageSize(Math.max(1, Math.floor(element.clientHeight / itemHeight)));
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, [boardReady, activeTab, layoutMode]);

  const locked = pending !== null || Boolean(loadError);
  const busy = locked || Boolean(editor);
  const selectedTask = board?.selectedTask;

  const onTimeOpen = board ? Math.max(0, board.summary.totalOpen - board.summary.overdueOpen) : 0;
  const overdueRate = board && board.summary.totalOpen > 0
    ? Math.round((board.summary.overdueOpen / board.summary.totalOpen) * 100)
    : 0;

  return (
    <section className="workspace-page task-board-page relative">
      <div className="workspace-panel flex flex-col gap-3 overflow-hidden! pb-16">
        {pending === 'board' && <p role="status" className="text-sm text-slate-600">Đang tải bảng…</p>}
        {taskId && board && !selectedTask && !notice && (
          <p ref={missingTaskStatus} role="status" tabIndex={-1} className="text-sm text-slate-600">
            Task không còn trong bảng đang mở.
          </p>
        )}
        {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
        {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
        {loadError && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-700">{loadError}</p>
            <Button type="button" variant="outline" disabled={pending !== null} onClick={reload}>Tải lại bảng</Button>
          </div>
        )}
        {editor && editor.mode === 'edit' && (
          <WorkspaceDialog title="Sửa task" onClose={closeEditor}>
            <TaskAssignmentForm key={editor.task.id} editor={editor} disabled={locked} cancel={closeEditor}
              save={input => write(`${taskPath}/${editor.task.id}`, 'PATCH', 'Đã lưu task.', input)} />
          </WorkspaceDialog>
        )}

        {board && activeTab === 'tasks' && (
          <div
            role="tabpanel"
            aria-label="Tasks"
            className={`min-h-0 flex-1 grid grid-cols-1 grid-rows-4 gap-3 ${
              layoutMode === 'columns' ? 'lg:grid-cols-4 lg:grid-rows-1' : 'lg:grid-cols-2 lg:grid-rows-2'
            }`}
          >
            {board.groups.map(group => {
              const items = selectedTask?.priorityGroup === group.priorityGroup
                ? [selectedTask, ...group.items.filter(task => task.id !== selectedTask.id)]
                : group.items;
              const page = Math.min(pages[group.priorityGroup] ?? 0, Math.max(0, Math.ceil(items.length / pageSize) - 1));
              const visible = items.slice(page * pageSize, (page + 1) * pageSize);
              const hasNext = (page + 1) * pageSize < items.length || Boolean(group.nextCursor);
              const isCreating = creating === group.priorityGroup;
              return (
                <section key={group.priorityGroup} aria-labelledby={`tasks-${group.priorityGroup}`}
                  onDoubleClick={() => { if (canWrite && !busy) startCreate(group.priorityGroup); }}
                  onDragOver={event => { if (dragging && canWrite) { event.preventDefault(); setDropTarget(group.priorityGroup); } }}
                  onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropTarget(null); }}
                  onDrop={event => {
                    event.preventDefault();
                    setDropTarget(null);
                    const task = dragging;
                    setDragging(null);
                    if (task && !busy) void moveTask(task, group.priorityGroup);
                  }}
                  className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border bg-white ${
                    dropTarget === group.priorityGroup ? 'border-teal-600 ring-2 ring-teal-600/40' : 'border-slate-200'}`}>
                  <h2 id={`tasks-${group.priorityGroup}`}
                    className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold">
                    {taskGroupLabels[group.priorityGroup]}
                  </h2>
                  <div ref={group.priorityGroup === board.groups[0]?.priorityGroup ? listRef : undefined} className="min-h-0 flex-1 overflow-hidden">
                    {isCreating ? (
                      <TaskCreateRow priorityGroup={group.priorityGroup} today={board.summary.asOfDate} disabled={locked} close={() => setCreating(null)}
                        save={input => write(taskPath, 'POST', 'Đã thêm task.', input)} />
                    ) : visible.length === 0 ? (
                      <p className="p-4 text-sm text-slate-600">
                        Chưa có task trong nhóm.{canWrite && ' Nhấp đúp để thêm task.'}
                      </p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {visible.map(task => {
                          const isSelected = task.id === selectedTask?.id;
                          return (
                            <li key={task.id} ref={isSelected ? selectedRow : undefined}
                              tabIndex={canWrite ? 0 : isSelected ? -1 : undefined}
                              draggable={canWrite && !busy}
                              onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; setDragging(task); }}
                              onDragEnd={() => { setDragging(null); setDropTarget(null); }}
                              onDoubleClick={event => event.stopPropagation()}
                              onContextMenu={event => {
                                if (!canWrite) return;
                                event.preventDefault();
                                setMenu({ task, x: event.clientX, y: event.clientY });
                              }}
                              className={`space-y-1 px-4 py-3 ${canWrite ? 'cursor-grab' : ''} ${dragging?.id === task.id ? 'opacity-50' : ''} ${isSelected ? 'bg-teal-50 ring-2 ring-inset ring-teal-700' : ''}`}>
                              <p className="line-clamp-1 whitespace-pre-wrap wrap-anywhere text-sm font-semibold">{task.title}</p>
                              {task.dueDate && (
                                <p className="text-xs text-slate-600">
                                  Hạn <time dateTime={task.dueDate}>{formatDate(task.dueDate)}</time>
                                  {task.dueDate < board.summary.asOfDate && <span className="ml-2 font-semibold text-red-700">Quá hạn</span>}
                                </p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 px-3 py-2">
                    <Button type="button" variant="outline" className="px-2.5" disabled={locked || page === 0}
                      onClick={() => setPages(value => ({ ...value, [group.priorityGroup]: page - 1 }))}>Trước</Button>
                    <span className="text-xs text-slate-600">
                      {pending === group.priorityGroup ? 'Đang tải…' : `Trang ${page + 1}`}
                    </span>
                    <Button type="button" variant="outline" className="px-2.5" disabled={locked || !hasNext}
                      onClick={() => void nextPage({ ...group, items }, page)}>Sau</Button>
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {board && activeTab === 'stats' && (
          <div role="tabpanel" aria-label="Thống kê" className="min-h-0 flex-1 space-y-5 overflow-auto pr-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Thống kê công việc</h2>
              <p className="text-xs text-slate-500">Tính đến ngày {formatDate(board.summary.asOfDate)}</p>
            </div>

            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <dt className="text-sm font-medium text-slate-600">Tổng task hiện tại</dt>
                <dd className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{board.summary.totalOpen}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <dt className="text-sm font-medium text-slate-600">Quá hạn</dt>
                <dd className="mt-2 flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-red-700">{board.summary.overdueOpen}</span>
                  {board.summary.totalOpen > 0 && (
                    <span className="text-xs font-medium text-red-600">({overdueRate}%)</span>
                  )}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <dt className="text-sm font-medium text-slate-600">Trong hạn</dt>
                <dd className="mt-2 text-3xl font-bold tabular-nums text-teal-800">{onTimeOpen}</dd>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <dt className="text-sm font-medium text-slate-600">Đã hoàn thành</dt>
                <dd className="mt-2 text-3xl font-bold tabular-nums text-emerald-700">{board.completed.total}</dd>
              </div>
            </dl>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Phân bổ theo 4 nhóm ưu tiên</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {board.groups.map(group => {
                  const overdueInGroup = group.items.filter(
                    task => task.dueDate !== null && task.dueDate < board.summary.asOfDate,
                  ).length;
                  return (
                    <div key={group.priorityGroup} className="rounded-xl border border-slate-200 bg-white p-4">
                      <p className="text-sm font-semibold text-slate-900">{taskGroupLabels[group.priorityGroup]}</p>
                      <div className="mt-3 flex items-center justify-between gap-4 text-sm">
                        <span className="text-slate-600">Đang mở</span>
                        <span className="font-bold tabular-nums text-slate-900">
                          {group.items.length}{group.nextCursor ? '+' : ''}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-4 text-sm">
                        <span className="text-slate-600">Quá hạn</span>
                        <span className={`font-bold tabular-nums ${overdueInGroup > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {overdueInGroup}{group.nextCursor ? '+' : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {board && activeTab === 'completed' && (
          <div role="tabpanel" aria-label="Completed Tasks" className="min-h-0 flex-1 space-y-3 overflow-auto pr-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Completed Tasks</h2>
              <span className="rounded-full bg-slate-200/80 px-3 py-1 text-xs font-semibold text-slate-700 tabular-nums">
                {board.completed.total} task
              </span>
            </div>

            {board.completed.items.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                Chưa có công việc nào đã hoàn thành.
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <ul className="divide-y divide-slate-100">
                  {board.completed.items.map(task => (
                    <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="whitespace-pre-wrap wrap-anywhere text-sm font-semibold text-slate-900">{task.title}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {taskGroupLabels[task.priorityGroup]}
                          </span>
                          {task.dueDate && (
                            <span>
                              Hạn <time dateTime={task.dueDate}>{formatDate(task.dueDate)}</time>
                            </span>
                          )}
                          {task.completedAt && (
                            <span>
                              Hoàn thành lúc <time dateTime={task.completedAt}>{formatCompletedAt(task.completedAt)}</time>
                            </span>
                          )}
                        </div>
                      </div>
                      {canWrite && (
                        <div className="flex shrink-0 items-center gap-2">
                          <Button type="button" variant="outline" className="min-h-9 px-3 text-xs" disabled={busy}
                            onClick={() => void restore(task)}>
                            <RotateCcw size={15} aria-hidden="true" />
                            Khôi phục
                          </Button>
                          <Button type="button" variant="outline" className="min-h-9 px-2.5 text-red-700 hover:bg-red-50"
                            aria-label={`Xóa task ${task.title}`} title="Xóa" disabled={busy}
                            onClick={() => void remove(task)}>
                            <Trash2 size={15} aria-hidden="true" />
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {board.completed.nextCursor && (
              <div className="flex justify-center pt-1">
                <Button type="button" variant="outline" disabled={locked} onClick={() => void loadMoreCompleted()}>
                  {pending === 'completed' ? 'Đang tải…' : 'Tải thêm'}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="fixed right-5 bottom-5 z-40 flex items-center gap-2">
        <div
          role="tablist"
          aria-label="Chuyển tab Task Assignment"
          className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur"
        >
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-9 rounded-lg px-3.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                activeTab === tab.id
                  ? 'bg-teal-800 text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={layoutMode === 'columns'}
          aria-label={layoutMode === 'columns' ? 'Khôi phục giao diện 4 góc' : 'Chuyển sang giao diện 4 cột'}
          title={layoutMode === 'columns' ? 'Khôi phục giao diện 4 góc' : 'Chuyển sang giao diện 4 cột'}
          onClick={() => {
            setLayoutMode(current => (current === 'quadrants' ? 'columns' : 'quadrants'));
            if (activeTab !== 'tasks') setActiveTab('tasks');
          }}
          className={`inline-flex min-h-12 items-center gap-2 rounded-xl border px-3.5 text-sm font-semibold shadow-lg backdrop-blur transition-colors outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            layoutMode === 'columns'
              ? 'border-teal-700 bg-teal-800 text-white hover:bg-teal-900'
              : 'border-slate-200 bg-white/95 text-slate-800 hover:bg-slate-100'
          }`}
        >
          {layoutMode === 'columns'
            ? <LayoutGrid size={18} aria-hidden="true" />
            : <Columns4 size={18} aria-hidden="true" />}
          <span className="hidden sm:inline">{layoutMode === 'columns' ? '4 góc' : '4 cột'}</span>
        </button>
      </div>

      {menu && (
        <div role="menu" aria-label="Thao tác task" style={{ left: menu.x, top: menu.y }}
          className="fixed z-50 min-w-36 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          onClick={event => event.stopPropagation()}>
          <button type="button" role="menuitem" disabled={busy} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-50"
            onClick={() => { const task = menu.task; setMenu(null); openEditor({ mode: 'edit', task }); }}>Sửa</button>
          <button type="button" role="menuitem" disabled={busy} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-100 disabled:opacity-50"
            onClick={() => { const task = menu.task; setMenu(null); void complete(task); }}>Hoàn thành</button>
          <button type="button" role="menuitem" disabled={busy} className="block w-full px-3 py-2 text-left text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
            onClick={() => { const task = menu.task; setMenu(null); void remove(task); }}>Xóa</button>
        </div>
      )}
    </section>
  );
}
