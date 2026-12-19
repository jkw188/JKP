'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  taskAssignmentCreateSchema, taskPriorityGroupSchema, type TaskAssignmentCreate, type TaskAssignmentDto,
  type TaskAssignmentUpdate, type TaskPriorityGroup,
} from '@jkp/contracts';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { ApiError, apiMessage } from '@/lib/api';

export const taskGroupLabels: Record<TaskPriorityGroup, string> = {
  IMPORTANT_URGENT: 'Quan trọng và gấp',
  IMPORTANT_NOT_URGENT: 'Quan trọng chưa gấp',
  URGENT_NOT_IMPORTANT: 'Gấp ít quan trọng',
  NOT_IMPORTANT_NOT_URGENT: 'Không quan trọng không gấp',
};

export type TaskEditor = { mode: 'edit'; task: TaskAssignmentDto };

function changesFrom(
  task: TaskAssignmentDto, input: TaskAssignmentCreate,
): TaskAssignmentUpdate {
  const changes: TaskAssignmentUpdate = {};
  if (task.priorityGroup !== input.priorityGroup) changes.priorityGroup = input.priorityGroup;
  if (task.title !== input.title) changes.title = input.title;
  if (task.dueDate !== input.dueDate) changes.dueDate = input.dueDate;
  return changes;
}

export function TaskAssignmentForm({ editor, disabled, cancel, save }: {
  editor: TaskEditor;
  disabled: boolean;
  cancel: () => void;
  save: (input: TaskAssignmentUpdate) => Promise<void>;
}) {
  const id = useId();
  const task = editor.task;
  const { control, register, handleSubmit, setError, formState: { errors, isSubmitting } } =
    useForm<TaskAssignmentCreate>({
      resolver: zodResolver(taskAssignmentCreateSchema),
      defaultValues: { title: task.title, priorityGroup: editor.task.priorityGroup, dueDate: task.dueDate },
    });

  const submit = handleSubmit(async input => {
    const payload = changesFrom(editor.task, input);
    if (!Object.keys(payload).length) return cancel();

    try {
      await save(payload);
    } catch (error) {
      const field = error instanceof ApiError && error.status === 400 ? error.field : undefined;
      const message = apiMessage(error);
      if (field === 'title' || field === 'dueDate' || field === 'priorityGroup') {
        setError(field, { message }, { shouldFocus: true });
      } else {
        setError('root', { message });
      }
    }
  });

  const dueDateError = errors.dueDate?.type === 'invalid_format'
    ? 'Nhập hạn hợp lệ theo định dạng YYYY-MM-DD.' : errors.dueDate?.message;

  return (
    <form noValidate onSubmit={event => {
      const dueDate = event.currentTarget.elements.namedItem('dueDate');
      if (dueDate instanceof HTMLInputElement && dueDate.validity.badInput) {
        event.preventDefault();
        setError('dueDate', { message: 'Nhập hạn hợp lệ theo định dạng YYYY-MM-DD.' }, { shouldFocus: true });
        return;
      }
      void submit(event);
    }} className="space-y-3">
      <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
        {(
          <div className="sm:col-span-2">
            <label htmlFor={`${id}-title`} className="mb-1 block text-sm font-semibold">Nội dung</label>
            <textarea id={`${id}-title`} className="form-input" rows={2} required autoFocus
              aria-invalid={Boolean(errors.title)} aria-describedby={errors.title ? `${id}-title-error` : undefined}
              {...register('title')} />
            {errors.title && <p id={`${id}-title-error`} role="alert" className="mt-1 text-sm text-red-700">{errors.title.message}</p>}
          </div>
        )}
        <div>
          <label htmlFor={`${id}-group`} className="mb-1 block text-sm font-semibold">Nhóm ưu tiên</label>
          <select id={`${id}-group`} className="form-input" required
            aria-invalid={Boolean(errors.priorityGroup)}
            aria-describedby={errors.priorityGroup ? `${id}-group-error` : undefined}
            {...register('priorityGroup')}>
            {taskPriorityGroupSchema.options.map(group => <option key={group} value={group}>{taskGroupLabels[group]}</option>)}
          </select>
          {errors.priorityGroup && (
            <p id={`${id}-group-error`} role="alert" className="mt-1 text-sm text-red-700">{errors.priorityGroup.message}</p>
          )}
        </div>
        {(
          <div>
            <label htmlFor={`${id}-due`} className="mb-1 block text-sm font-semibold">Hạn (tùy chọn)</label>
            <Controller control={control} name="dueDate" render={({ field: { value, onChange, ...field } }) => (
              <div className="flex gap-2">
                <input id={`${id}-due`} className="form-input min-w-0" type="date"
                  aria-invalid={Boolean(dueDateError)} aria-describedby={dueDateError ? `${id}-due-error` : undefined}
                  {...field} value={value ?? ''} onChange={event => onChange(event.target.value || null)} />
                <Button type="button" variant="outline" className="shrink-0 px-3"
                  disabled={!value} onClick={() => onChange(null)}>Xóa hạn</Button>
              </div>
            )} />
            {dueDateError && <p id={`${id}-due-error`} role="alert" className="mt-1 text-sm text-red-700">{dueDateError}</p>}
          </div>
        )}
      </fieldset>
      {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      <div className="workspace-form-actions">
        <Button type="submit" disabled={disabled || isSubmitting}>{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={cancel}>Hủy</Button>
      </div>
    </form>
  );
}

function parseDueDate(text: string, today: string): string | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const parts = value.split(/[./-]/);
  if (parts.length > 3 || parts.some(part => !/^\d+$/.test(part))) return undefined;
  const [currentYear, currentMonth] = today.split('-').map(Number);
  const day = Number(parts[0]);
  const month = parts.length > 1 ? Number(parts[1]) : currentMonth;
  let year = currentYear;
  if (parts.length === 3) {
    if (parts[2].length !== 2 && parts[2].length !== 4) return undefined;
    year = parts[2].length === 2 ? 2000 + Number(parts[2]) : Number(parts[2]);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function TaskCreateRow({ priorityGroup, today, disabled, close, save }: {
  priorityGroup: TaskPriorityGroup;
  today: string;
  disabled: boolean;
  close: () => void;
  save: (input: TaskAssignmentCreate) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit() {
    if (saving || disabled) return;
    const dueDate = parseDueDate(due, today);
    if (dueDate === undefined) return setError('Nhập hạn hợp lệ, ví dụ 25.12.26, 25-12-2026, 25/12 hoặc 25.');
    const parsed = taskAssignmentCreateSchema.safeParse({ title, priorityGroup, dueDate });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.');
    setSaving(true);
    setError('');
    try {
      await save(parsed.data);
    } catch (caught) {
      setError(apiMessage(caught));
      setSaving(false);
    }
  }

  function move(event: KeyboardEvent<HTMLInputElement>, direction: -1 | 1) {
    const input = event.currentTarget;
    const atEdge = direction === 1
      ? input.selectionStart === input.value.length && input.selectionEnd === input.value.length
      : input.selectionStart === 0 && input.selectionEnd === 0;
    if (!atEdge) return;
    const fields = Array.from(form.current?.querySelectorAll('input') ?? []);
    const target = fields[fields.indexOf(input) + direction];
    if (target) { event.preventDefault(); target.focus(); }
  }

  return (
    <form ref={form} noValidate className="p-3"
      onSubmit={event => { event.preventDefault(); void submit(); }}
      onBlur={event => {
        if (!title.trim() && !due.trim() && !event.currentTarget.contains(event.relatedTarget as Node | null)) close();
      }}>
      <div className="flex gap-2">
        <input aria-label="Nội dung" placeholder="Nội dung task" autoFocus className="form-input min-w-0 flex-1"
          value={title} disabled={saving} onChange={event => setTitle(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } else if (event.key === 'ArrowRight') move(event, 1); else if (event.key === 'Escape') close(); }} />
        <input aria-label="Hạn (tùy chọn)" placeholder="dd.mm.yy" className="form-input w-32 shrink-0"
          value={due} disabled={saving} onChange={event => setDue(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void submit(); } else if (event.key === 'ArrowLeft') move(event, -1); else if (event.key === 'Escape') close(); }} />
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  );
}
