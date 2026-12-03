'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  taskAssignmentCreateSchema, taskPriorityGroupSchema, type TaskAssignmentCreate, type TaskAssignmentDto,
  type TaskAssignmentUpdate, type TaskPriorityGroup,
} from '@jkp/contracts';
import { useEffect, useId } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { ApiError, apiMessage } from '@/lib/api';

export const taskGroupLabels: Record<TaskPriorityGroup, string> = {
  IMPORTANT_URGENT: 'Quan trọng và gấp',
  IMPORTANT_NOT_URGENT: 'Quan trọng chưa gấp',
  URGENT_NOT_IMPORTANT: 'Gấp ít quan trọng',
  NOT_IMPORTANT_NOT_URGENT: 'Không quan trọng không gấp',
};

export type TaskEditor = { mode: 'create' } | { mode: 'edit' | 'move'; task: TaskAssignmentDto };

function changesFrom(
  task: TaskAssignmentDto, input: TaskAssignmentCreate, mode: 'edit' | 'move',
): TaskAssignmentUpdate {
  const changes: TaskAssignmentUpdate = {};
  if (task.priorityGroup !== input.priorityGroup) changes.priorityGroup = input.priorityGroup;
  if (mode === 'edit') {
    if (task.title !== input.title) changes.title = input.title;
    if (task.dueDate !== input.dueDate) changes.dueDate = input.dueDate;
  }
  return changes;
}

export function TaskAssignmentForm({ editor, disabled, cancel, save }: {
  editor: TaskEditor;
  disabled: boolean;
  cancel: () => void;
  save: (input: TaskAssignmentUpdate) => Promise<void>;
}) {
  const id = useId();
  const task = editor.mode === 'create' ? undefined : editor.task;
  const moving = editor.mode === 'move';
  const { control, register, handleSubmit, setError, setFocus, formState: { errors, isSubmitting } } =
    useForm<TaskAssignmentCreate>({
      resolver: zodResolver(taskAssignmentCreateSchema),
      defaultValues: { title: task?.title ?? '', priorityGroup: task?.priorityGroup ?? 'IMPORTANT_URGENT', dueDate: task?.dueDate ?? null },
    });

  useEffect(() => setFocus(moving ? 'priorityGroup' : 'title'), [moving, setFocus]);

  const submit = handleSubmit(async input => {
    const payload = editor.mode === 'create' ? input : changesFrom(editor.task, input, editor.mode);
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
    }} aria-labelledby={`${id}-heading`}
      className="space-y-3 rounded-xl border border-teal-200 bg-white p-4 sm:p-5">
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {editor.mode === 'create' ? 'Thêm task' : moving ? 'Chuyển nhóm' : 'Sửa task'}
      </h2>
      {moving && <p className="wrap-anywhere text-sm text-slate-700">{task?.title}</p>}
      <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
        {!moving && (
          <div className="sm:col-span-2">
            <label htmlFor={`${id}-title`} className="mb-1 block text-sm font-semibold">Nội dung</label>
            <textarea id={`${id}-title`} className="form-input" rows={2} required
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
        {!moving && (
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
      <div className="flex gap-2">
        <Button type="submit" disabled={disabled || isSubmitting}>{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={cancel}>Hủy</Button>
      </div>
    </form>
  );
}
