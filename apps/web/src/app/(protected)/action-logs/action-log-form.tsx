'use client';

import {
  actionLogCategoryLabels, actionLogCategorySchema, actionLogInputErrorSchema, actionLogSourceSchema,
  calendarDateFormatter, type ActionLogDto, type ActionLogProjects, type ActionLogUpdate,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useTransition, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { savePlan } from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';
import { QuarterProjectSelect } from './quarter-project-select';

type FormValues = Pick<ActionLogDto, 'logDate' | 'title' | 'content' | 'source' | 'note'> & {
  category: NonNullable<ActionLogDto['category']> | '';
  quarterProjectId: string;
};

const blankToNull = (value: string) => value.trim() || null;

function Field({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 text-sm">
      <label className="block space-y-1.5">
        <span className="block font-semibold">{label}</span>
        {children}
      </label>
      {error && <span role="alert" className="block text-red-700">{error}</span>}
    </div>
  );
}

export function ActionLogForm({ timeZone, today, canWrite, log, projects, onCancel, onSave }: {
  timeZone: string; today: string; canWrite: boolean;
  log: ActionLogDto; projects: ActionLogProjects; onSave: (log: ActionLogDto) => void; onCancel: () => void;
}) {
  const router = useRouter();
  const [checkingAccess, checkAccess] = useTransition();
  const {
    control, handleSubmit, register, setError, setValue, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<FormValues>({
    defaultValues: {
      logDate: log.logDate,
      category: log.category ?? '',
      title: log.title,
      content: log.content,
      source: log.source ?? '',
      note: log.note ?? '',
      quarterProjectId: log.quarterProjectId ?? '',
    },
  });
  const category = useWatch({ control, name: 'category' });
  const projectId = useWatch({ control, name: 'quarterProjectId' });
  const writable = canWrite && !checkingAccess;

  const submit = handleSubmit(async input => {
    if (!writable) return;
    if (dirtyFields.logDate && (!input.logDate || input.logDate > calendarDateFormatter(timeZone)(new Date()))) {
      setError('logDate', { message: 'Ngày thực hiện phải từ hôm nay trở về trước.' });
      return;
    }
    if (dirtyFields.source && !actionLogSourceSchema.safeParse(input.source).success) {
      setError('source', { message: 'Nhập đường dẫn bắt đầu bằng https:// hoặc http://.' });
      return;
    }
    const patch: ActionLogUpdate = {
      logDate: dirtyFields.logDate ? input.logDate : undefined,
      category: dirtyFields.category && input.category ? input.category : undefined,
      title: dirtyFields.title ? input.title : undefined,
      content: dirtyFields.content ? input.content : undefined,
      source: dirtyFields.source ? input.source : undefined,
      note: dirtyFields.note ? input.note : undefined,
      quarterProjectId: dirtyFields.quarterProjectId ? input.quarterProjectId : undefined,
    };
    if (Object.values(patch).every(value => value === undefined)) return onCancel();
    try {
      onSave(await savePlan<ActionLogDto>(`/action-logs/${log.id}`, 'PATCH', patch));
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.code === 'FEATURE_DISABLED') return window.location.replace('/action-logs');
        if (error.code === 'FEATURE_LOCKED') {
          setError('root', { message: error.message });
          checkAccess(() => router.refresh());
          return;
        }
        if (error.status === 403) return router.replace('/access-denied');
        const details = actionLogInputErrorSchema.shape.issues.safeParse(error.issues);
        if (details.success) {
          for (const { field, message } of details.data) {
            if (field in input) setError(field as keyof FormValues, { message });
          }
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  if (!canWrite && !isDirty) return null;

  return (
    <form noValidate onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5">
      <fieldset disabled={isSubmitting} className="space-y-4">
        {projects.items.length > 0 && <QuarterProjectSelect projects={projects} value={projectId}
          onChange={id => setValue('quarterProjectId', id, { shouldDirty: true })} disabled={!writable} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ngày thực hiện" error={errors.logDate?.message}>
            <input type="date" className="form-input" required readOnly={!writable} max={today}
              aria-invalid={!!errors.logDate} {...register('logDate')} />
          </Field>
          <Field label="Nhóm" error={errors.category?.message}>
            <select className="form-input" required disabled={!writable} aria-invalid={!!errors.category} {...register('category')}>
              <option value="" disabled>Chọn nhóm</option>
              {actionLogCategorySchema.options.map(value => (
                <option key={value} value={value}>{actionLogCategoryLabels[value]}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={category === 'BOOK' ? 'Sách' : 'Tiêu đề'} error={errors.title?.message}>
          <input className="form-input" required readOnly={!writable} aria-invalid={!!errors.title} {...register('title')} />
        </Field>
        <Field label="Nội dung" error={errors.content?.message}>
          <textarea className="form-input" rows={5} required readOnly={!writable} aria-invalid={!!errors.content} {...register('content')} />
        </Field>
        <Field label="Nguồn" error={errors.source?.message}>
          <input className="form-input" readOnly={!writable} aria-invalid={!!errors.source} {...register('source', { setValueAs: blankToNull })} />
        </Field>
        <Field label="Ghi chú" error={errors.note?.message}>
          <textarea className="form-input" rows={3} readOnly={!writable} aria-invalid={!!errors.note}
            {...register('note', { setValueAs: blankToNull })} />
        </Field>
        {canWrite && errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        <div className="workspace-form-actions">
          {writable && <Button type="submit">{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>}
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </fieldset>
    </form>
  );
}
