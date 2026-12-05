'use client';

import {
  taskPriorityGroupSchema, type TaskAssignmentDto, type TaskAssignmentPage, type TaskAssignmentSummary,
  type TaskAssignmentUpdate, type TaskPriorityGroup,
} from '@jkp/contracts';
import { Plus } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { TaskAssignmentForm, taskGroupLabels, type TaskEditor } from './task-assignment-form';

const taskPath = '/task-assignments';
type GroupPage = TaskAssignmentPage & { priorityGroup: TaskPriorityGroup };
type Board = { summary: TaskAssignmentSummary; groups: GroupPage[]; selectedTask?: TaskAssignmentDto };
type Pending = 'board' | 'write' | TaskPriorityGroup | null;

function getGroup(priorityGroup: TaskPriorityGroup, cursor?: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ priorityGroup });
  if (cursor) query.set('cursor', cursor);
  return api<TaskAssignmentPage>(`${taskPath}?${query}`, { signal });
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
  const [editor, setEditor] = useState<TaskEditor>();
  const heading = useRef<HTMLHeadingElement>(null);
  const editorTrigger = useRef<HTMLButtonElement>(null);
  const selectedRow = useRef<HTMLLIElement>(null);
  const appliedFocus = useRef(false);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const [summary, groups, selectedTask] = await Promise.all([
        api<TaskAssignmentSummary>(`${taskPath}/summary`, { signal }),
        Promise.all(taskPriorityGroupSchema.options.map(async priorityGroup => ({
          priorityGroup, ...await getGroup(priorityGroup, undefined, signal),
        }))),
        getSelectedTask(taskId, signal),
      ]);
      if (signal?.aborted) return;
      setBoard({ summary, groups, selectedTask });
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
    if (!taskId || !board || appliedFocus.current) return;
    appliedFocus.current = true;
    if (selectedRow.current) {
      selectedRow.current.focus({ preventScroll: true });
      selectedRow.current.scrollIntoView({ block: 'center' });
    } else {
      heading.current?.focus();
    }
  }, [board, taskId]);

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

  function openEditor(next: TaskEditor, trigger: HTMLButtonElement) {
    setNotice('');
    setActionError('');
    editorTrigger.current = trigger;
    setEditor(next);
  }

  function closeEditor() {
    setEditor(undefined);
    requestAnimationFrame(() => {
      const trigger = editorTrigger.current;
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else heading.current?.focus();
    });
  }

  async function write(path: string, method: 'POST' | 'PATCH' | 'PUT', message: string, body?: TaskAssignmentUpdate) {
    setPending('write');
    setNotice('');
    setActionError('');
    try {
      await api<TaskAssignmentDto>(path, body ? {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      } : { method });
      if (editor) setEditor(undefined);
      heading.current?.focus();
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

  const locked = pending !== null || Boolean(loadError);
  const selectedTask = board?.selectedTask;
  const groups = board?.groups.map(group => (
    selectedTask?.priorityGroup === group.priorityGroup && !group.items.some(item => item.id === selectedTask.id)
      ? { ...group, items: [selectedTask, ...group.items] }
      : group
  ));

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold tracking-tight">Task Assignment</h1>
        {canWrite && (
          <Button type="button" disabled={!board || locked || Boolean(editor)}
            onClick={event => openEditor({ mode: 'create' }, event.currentTarget)}>
            <Plus size={17} aria-hidden="true" /> Thêm task
          </Button>
        )}
      </header>
      <dl aria-live="polite" className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-sm font-medium text-slate-600">Tổng task</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">{board?.summary.totalOpen ?? '—'}</dd>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <dt className="text-sm font-medium text-slate-600">Quá hạn</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-red-700">{board?.summary.overdueOpen ?? '—'}</dd>
        </div>
      </dl>
      {pending === 'board' && <p role="status" className="text-sm text-slate-600">Đang tải bảng…</p>}
      {taskId && board && !selectedTask && !notice && (
        <p role="status" className="text-sm text-slate-600">Task không còn trong bảng đang mở.</p>
      )}
      {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
      {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      {loadError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">{loadError}</p>
          <Button type="button" variant="outline" disabled={pending !== null} onClick={reload}>Tải lại bảng</Button>
        </div>
      )}
      {editor && (
        <TaskAssignmentForm key={editor.mode === 'create' ? 'create' : `${editor.mode}-${editor.task.id}`}
          editor={editor} disabled={locked} cancel={closeEditor}
          save={input => editor.mode === 'create'
            ? write(taskPath, 'POST', 'Đã thêm task.', input)
            : write(`${taskPath}/${editor.task.id}`, 'PATCH',
              editor.mode === 'move' ? 'Đã chuyển nhóm.' : 'Đã lưu task.', input)} />
      )}
      {board && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {groups?.map(group => (
            <section key={group.priorityGroup} aria-labelledby={`tasks-${group.priorityGroup}`}
              className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
              <h2 id={`tasks-${group.priorityGroup}`}
                className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold">
                {taskGroupLabels[group.priorityGroup]}
              </h2>
              {group.items.length === 0 ? (
                <p className="p-4 text-sm text-slate-600">Chưa có task trong nhóm.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {group.items.map(task => (
                    <li key={task.id} ref={task.id === selectedTask?.id ? selectedRow : undefined}
                      tabIndex={task.id === selectedTask?.id ? -1 : undefined}
                      className={`space-y-2 p-4 ${task.id === selectedTask?.id ? 'bg-teal-50 ring-2 ring-inset ring-teal-700' : ''}`}>
                      <p id={`task-title-${task.id}`} className="whitespace-pre-wrap wrap-anywhere text-sm font-semibold">{task.title}</p>
                      {task.dueDate && (
                        <p className="text-xs text-slate-600">
                          Hạn <time dateTime={task.dueDate}>{task.dueDate.split('-').reverse().join('/')}</time>
                          {task.dueDate < board.summary.asOfDate && <span className="ml-2 font-semibold text-red-700">Quá hạn</span>}
                        </p>
                      )}
                      {canWrite && (
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" className="px-2.5" disabled={locked || Boolean(editor)}
                            aria-describedby={`task-title-${task.id}`}
                            onClick={event => openEditor({ mode: 'edit', task }, event.currentTarget)}>Sửa</Button>
                          <Button type="button" variant="outline" className="px-2.5" disabled={locked || Boolean(editor)}
                            aria-describedby={`task-title-${task.id}`}
                            onClick={event => openEditor({ mode: 'move', task }, event.currentTarget)}>Chuyển nhóm</Button>
                          <Button type="button" variant="outline" className="px-2.5" disabled={locked || Boolean(editor)}
                            aria-describedby={`task-title-${task.id}`}
                            onClick={() => complete(task)}>Hoàn thành</Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {group.nextCursor && (
                <div className="border-t border-slate-100 p-4">
                  <Button type="button" variant="outline" disabled={locked} onClick={() => loadMore(group)}>
                    {pending === group.priorityGroup ? 'Đang tải thêm…' : 'Tải thêm'}
                  </Button>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
