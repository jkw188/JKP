'use client';

import {
  taskPriorityGroupSchema, type CompletedTaskAssignmentPage, type TaskAssignmentDto, type TaskAssignmentPage,
  type TaskAssignmentSummary, type TaskAssignmentUpdate, type TaskPriorityGroup,
} from '@jkp/contracts';
import { Columns4, GripVertical, LayoutGrid, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TablePagination, useCursorPages } from '@/components/ui/table-pagination';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';
import { TaskAssignmentForm, TaskCreateRow, taskGroupLabels, type TaskEditor } from './task-assignment-form';

const taskPath = '/task-assignments';
const completedPageSize = 6;
const itemHeight = 68;
type GroupPage = TaskAssignmentPage & { priorityGroup: TaskPriorityGroup };
type Board = {
  summary: TaskAssignmentSummary;
  groups: GroupPage[];
  completed: CompletedTaskAssignmentPage;
  selectedTask?: TaskAssignmentDto;
};
type Pending = 'board' | 'write' | 'completed' | TaskPriorityGroup | null;
type BoardTab = 'tasks' | 'summary';
type LayoutMode = 'quadrants' | 'columns';

const tabs: { id: BoardTab; label: string }[] = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'summary', label: 'Thống kê & Đã xong' },
];

const groupTheme: Record<TaskPriorityGroup, { head: string; badge: string; tint: string }> = {
  IMPORTANT_URGENT: {
    head: 'text-[#e76f78]',
    badge: 'bg-[#e76f78]/15 text-[#e76f78]',
    tint: 'task-tint-urgent',
  },
  IMPORTANT_NOT_URGENT: {
    head: 'text-[#f0b860]',
    badge: 'bg-[#f0b860]/15 text-[#f0b860]',
    tint: 'task-tint-important',
  },
  URGENT_NOT_IMPORTANT: {
    head: 'text-[#64c5eb]',
    badge: 'bg-[#64c5eb]/14 text-[#a6e3f7]',
    tint: 'task-tint-delegate',
  },
  NOT_IMPORTANT_NOT_URGENT: {
    head: 'text-[#a2b0cc]',
    badge: 'bg-white/8 text-[#a2b0cc]',
    tint: 'task-tint-low',
  },
};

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
  const query = new URLSearchParams({ pageSize: String(completedPageSize) });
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
  const toast = useToast();
  const completedPages = useCursorPages(completedPageSize);
  const resetCompletedPage = completedPages.reset;
  const [board, setBoard] = useState<Board>();
  const [pending, setPending] = useState<Pending>('board');
  const [loadError, setLoadError] = useState('');
  const notice = '';
  const setNotice = (message: string) => { if (message) toast.success(message); };
  const setActionError = (message: string) => { if (message) toast.error(message); };
  const [activeTab, setActiveTab] = useState<BoardTab>('tasks');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('columns');
  const [pageSize, setPageSize] = useState(4);
  const listRef = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<TaskEditor>();
  const [creating, setCreating] = useState<TaskPriorityGroup | null>(null);
  const [menu, setMenu] = useState<{ task: TaskAssignmentDto; x: number; y: number } | null>(null);
  const [pages, setPages] = useState<Partial<Record<TaskPriorityGroup, number>>>({});
  const [dragging, setDragging] = useState<TaskAssignmentDto | null>(null);
  const [dropTarget, setDropTarget] = useState<TaskPriorityGroup | null>(null);
  const [barPos, setBarPos] = useState<{ x: number; y: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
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
      resetCompletedPage();
      setLoadError('');
    } catch (error) {
      if (!signal?.aborted) setLoadError(`Không tải được bảng. ${apiMessage(error)}`);
    }
  }, [resetCompletedPage, taskId]);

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

  async function loadCompleted(cursor: string, direction: 'previous' | 'next') {
    setPending("completed");
    setActionError("");
    try {
      const completed = await getCompleted(cursor);
      setBoard(current => current && { ...current, completed });
      if (direction === "next") completedPages.next(cursor);
      else completedPages.previous();
    } catch (error) {
      setActionError("Không tải được trang công việc đã hoàn thành. " + apiMessage(error));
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
      <div className="workspace-panel flex flex-col gap-3 overflow-hidden!">
        {pending === 'board' && <p role="status" className="text-sm text-slate-600">Đang tải bảng…</p>}
        {taskId && board && !selectedTask && !notice && (
          <p ref={missingTaskStatus} role="status" tabIndex={-1} className="text-sm text-slate-600">
            Task không còn trong bảng đang mở.
          </p>
        )}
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
              const theme = groupTheme[group.priorityGroup];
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
                  className={`flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[4px] border bg-[#323954] ${
                    dropTarget === group.priorityGroup ? 'border-[#64c5eb] ring-2 ring-[#64c5eb]/40' : 'border-[#94aed7]/13'}`}>
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#94aed7]/13 px-3.5 py-2.5">
                    <h2 id={`tasks-${group.priorityGroup}`} className={`text-[12.5px] font-bold ${theme.head}`}>
                      {taskGroupLabels[group.priorityGroup]}
                    </h2>
                    <span className={`rounded-[3px] px-2 py-0.5 font-mono text-[11px] font-semibold ${theme.badge}`}>
                      {items.length}{group.nextCursor ? '+' : ''}
                    </span>
                  </div>
                  <div ref={group.priorityGroup === board.groups[0]?.priorityGroup ? listRef : undefined} className="min-h-0 flex-1 p-2">
                    {isCreating ? (
                      <TaskCreateRow priorityGroup={group.priorityGroup} today={board.summary.asOfDate} disabled={locked} close={() => setCreating(null)}
                        save={input => write(taskPath, 'POST', 'Đã thêm task.', input)} />
                    ) : visible.length === 0 ? (
                      <p className="p-3 text-center text-xs text-[#99a8c6]">
                        Chưa có task trong nhóm.{canWrite && ' Nhấp đúp để thêm task.'}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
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
                              className={`rounded-[3px] border px-3 py-2 transition-colors hover:brightness-110 ${theme.tint} ${canWrite ? 'cursor-grab' : ''} ${dragging?.id === task.id ? 'opacity-50' : ''} ${isSelected ? 'ring-2 ring-inset ring-[#64c5eb]' : ''}`}>
                              <p className="line-clamp-1 whitespace-pre-wrap wrap-anywhere text-[12.5px] font-bold text-[#f1f5fb]">{task.title}</p>
                              {task.dueDate ? (
                                <p className="font-mono text-[11px] text-[#99a8c6]">
                                  <time dateTime={task.dueDate}>{formatDate(task.dueDate)}</time>
                                  {task.dueDate < board.summary.asOfDate && <span className="ml-2 font-sans font-semibold text-[#e76f78]">Quá hạn</span>}
                                </p>
                              ) : (
                                <p className="text-[11px] text-[#99a8c6]">Không có hạn</p>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <TablePagination start={page * pageSize + 1} end={visible.length ? page * pageSize + visible.length : 0}
                    total={group.nextCursor ? undefined : items.length} page={page + 1} label="task" pending={locked || isCreating}
                    pageCount={group.nextCursor ? undefined : Math.max(1, Math.ceil(items.length / pageSize))}
                    previous={page > 0 ? () => setPages(value => ({ ...value, [group.priorityGroup]: page - 1 })) : undefined}
                    next={hasNext ? () => void nextPage({ ...group, items }, page) : undefined} />
                </section>
              );
            })}
          </div>
        )}

        {board && activeTab === 'summary' && (
          <div role="tabpanel" aria-label="Thống kê và Completed Tasks" className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            <dl className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-[4px] border border-[#94aed7]/13 bg-[#323954] px-3.5 py-3">
                <dt className="text-[11px] font-medium text-[#99a8c6]">Tổng task đang mở</dt>
                <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#f1f5fb]">{board.summary.totalOpen}</dd>
              </div>
              <div className="rounded-[4px] border border-[#94aed7]/13 bg-[#323954] px-3.5 py-3">
                <dt className="text-[11px] font-medium text-[#99a8c6]">Quá hạn</dt>
                <dd className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#e76f78]">{board.summary.overdueOpen}</span>
                  {board.summary.totalOpen > 0 && (
                    <span className="font-mono text-xs font-medium text-[#e76f78]">({overdueRate}%)</span>
                  )}
                </dd>
              </div>
              <div className="rounded-[4px] border border-[#94aed7]/13 bg-[#323954] px-3.5 py-3">
                <dt className="text-[11px] font-medium text-[#99a8c6]">Trong hạn</dt>
                <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#2ecc8f]">{onTimeOpen}</dd>
              </div>
              <div className="rounded-[4px] border border-[#94aed7]/13 bg-[#323954] px-3.5 py-3">
                <dt className="text-[11px] font-medium text-[#99a8c6]">Đã hoàn thành</dt>
                <dd className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#64c5eb]">{board.completed.total}</dd>
              </div>
            </dl>

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[4px] border border-[#94aed7]/13 bg-[#323954] p-3.5">
              <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="section-title-accent">Completed Tasks</h2>
                  <span className="rounded-[3px] bg-[#64c5eb]/14 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#a6e3f7]">
                    {board.completed.total} task
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#99a8c6]">
                  <span>Phân bổ mở:</span>
                  {board.groups.map((group, idx) => (
                    <span key={group.priorityGroup}>
                      {idx > 0 && <span className="mr-2">·</span>}
                      <strong className={`font-mono ${groupTheme[group.priorityGroup].head}`}>
                        {group.items.length}{group.nextCursor ? '+' : ''}
                      </strong>{' '}
                      {taskGroupLabels[group.priorityGroup]}
                    </span>
                  ))}
                </div>
              </div>

              {board.completed.items.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#99a8c6]">Chưa có công việc nào đã hoàn thành.</p>
              ) : (
                <div className="flex-1 paged-table-scroll rounded-[4px] border border-[#94aed7]/13">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-[#262d46] text-[11px] font-semibold text-[#99a8c6]">
                      <tr>
                        <th className="px-3 py-2.5">Tên công việc</th>
                        <th className="px-3 py-2.5">Nhóm ưu tiên</th>
                        <th className="px-3 py-2.5">Hạn</th>
                        <th className="px-3 py-2.5">Hoàn thành lúc</th>
                        {canWrite && <th className="px-3 py-2.5 text-right">Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#94aed7]/12">
                      {board.completed.items.map(task => (
                        <tr key={task.id} className="hover:bg-[#64c5eb]/5">
                          <td className="px-3 py-2.5 font-semibold text-[#f1f5fb]">{task.title}</td>
                          <td className="px-3 py-2.5">
                            <span className={`rounded-[3px] px-2 py-0.5 text-[11px] font-semibold ${groupTheme[task.priorityGroup].badge}`}>
                              {taskGroupLabels[task.priorityGroup]}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#a2b0cc]">
                            {task.dueDate ? formatDate(task.dueDate) : '—'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#99a8c6]">
                            {task.completedAt ? formatCompletedAt(task.completedAt) : '—'}
                          </td>
                          {canWrite && (
                            <td className="px-3 py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-7 px-2.5 text-xs"
                                  disabled={busy}
                                  onClick={() => void restore(task)}
                                >
                                  <RotateCcw size={13} aria-hidden="true" /> Khôi phục
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="min-h-7 border-[#e76f78]/35 px-2 text-[#e76f78] hover:bg-[#e76f78]/15"
                                  aria-label={`Xóa task ${task.title}`}
                                  title="Xóa"
                                  disabled={busy}
                                  onClick={() => void remove(task)}
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <TablePagination start={completedPages.offset + 1}
                end={board.completed.items.length ? completedPages.offset + board.completed.items.length : 0}
                total={board.completed.total} page={completedPages.page} label="task" pending={locked}
                pageCount={Math.max(1, Math.ceil(board.completed.total / completedPageSize))}
                previous={completedPages.page > 1 ? () => void loadCompleted(completedPages.previousCursor, "previous") : undefined}
                next={board.completed.nextCursor ? () => void loadCompleted(board.completed.nextCursor!, "next") : undefined} />

            </div>
          </div>
        )}
      </div>

      {/* Draggable Floating Bar */}
      <div
        ref={barRef}
        className="floating-ta-bar"
        style={barPos ? { left: barPos.x, top: barPos.y, right: 'auto', bottom: 'auto' } : undefined}
      >
        <button
          type="button"
          aria-label="Kéo thanh công cụ"
          title="Kéo để di chuyển thanh công cụ"
          onPointerDown={event => {
            const bar = barRef.current;
            if (!bar) return;
            const rect = bar.getBoundingClientRect();
            const offsetX = event.clientX - rect.left;
            const offsetY = event.clientY - rect.top;
            const onMove = (e: PointerEvent) => {
              const x = Math.max(8, Math.min(window.innerWidth - rect.width - 8, e.clientX - offsetX));
              const y = Math.max(8, Math.min(window.innerHeight - rect.height - 8, e.clientY - offsetY));
              setBarPos({ x, y });
            };
            const onUp = () => {
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
          }}
          className="grid size-7 cursor-grab place-items-center rounded text-[#99a8c6] hover:text-white active:cursor-grabbing"
        >
          <GripVertical size={15} aria-hidden="true" />
        </button>

        <div
          role="tablist"
          aria-label="Chuyển tab Task Assignment"
          className="seg-tabs"
        >
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="seg-btn"
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={layoutMode === 'quadrants'}
          aria-label={layoutMode === 'columns' ? 'Chuyển sang giao diện 2x2' : 'Chuyển sang giao diện 4 cột'}
          title={layoutMode === 'columns' ? 'Chuyển sang giao diện 2x2' : 'Chuyển sang giao diện 4 cột'}
          onClick={() => {
            setLayoutMode(current => (current === 'columns' ? 'quadrants' : 'columns'));
            if (activeTab !== 'tasks') setActiveTab('tasks');
          }}
          className="icon-action-btn size-8"
        >
          {layoutMode === 'columns'
            ? <LayoutGrid size={15} aria-hidden="true" />
            : <Columns4 size={15} aria-hidden="true" />}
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
