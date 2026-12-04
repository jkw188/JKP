'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  lessonCreateSchema, lessonStatusSchema, lessonUpdateSchema, maxLearningPosition, type LessonDto,
  type RoadmapDto, type SubjectDto,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { lessonStatusLabels } from './learning-display';

const editorSchema = lessonCreateSchema.extend({
  status: lessonUpdateSchema.shape.status,
  progressNote: lessonUpdateSchema.shape.progressNote,
});
type EditorInput = z.infer<typeof editorSchema>;
type LearningItem = RoadmapDto | SubjectDto | LessonDto;
const editFields = ['title', 'description', 'position', 'status', 'progressNote'] as const;
const blankToNull = (value: string) => value.trim() === '' ? null : value;

function formValues(item?: LearningItem): EditorInput {
  return {
    title: item?.title ?? '',
    description: item?.description ?? null,
    ...(item && 'position' in item ? { position: item.position } : {}),
    ...(item && 'status' in item ? { status: item.status, progressNote: item.progressNote } : {}),
  };
}

function LearningField({ label, error, help, children }: {
  label: string;
  error?: string;
  help?: string;
  children: (attributes: { id: string; className: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">{label}</label>
      {children({
        id, className: 'form-input', 'aria-invalid': !!error,
        'aria-describedby': error ? `${id}-error` : help ? `${id}-help` : undefined,
      })}
      {error
        ? <p id={`${id}-error`} className="mt-1 text-sm text-red-700" role="alert">{error}</p>
        : help && <p id={`${id}-help`} className="mt-1 text-sm text-slate-600">{help}</p>}
    </div>
  );
}

export function LearningEditor({ kind, path, item }: {
  kind: 'lộ trình' | 'môn học' | 'bài học';
  path: string;
  item?: LearningItem;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const hasProgress = !!item && 'status' in item;
  const [open, setOpen] = useState(hasProgress);
  const [saved, setSaved] = useState(false);
  const [missing, setMissing] = useState(false);
  const heading = `${item ? 'Sửa' : 'Thêm'} ${kind}`;
  const { register, handleSubmit, reset, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } =
    useForm<EditorInput>({ resolver: zodResolver(editorSchema), defaultValues: formValues(item) });
  const busy = isSubmitting || refreshing;
  const submit = handleSubmit(async input => {
    setSaved(false);
    setMissing(false);
    if (item && 'position' in item && input.position === undefined) {
      return setError('position', { message: 'Nhập thứ tự.' }, { shouldFocus: true });
    }
    const body = item
      ? Object.fromEntries(editFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    if (item && Object.keys(body).length === 0) return;

    try {
      const result = await api<LearningItem>(path, {
        method: item ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      reset(formValues(item ? result : undefined));
      setSaved(true);
      if (!item) setOpen(false);
      startRefresh(() => router.refresh());
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        const field = editFields.find(name => name === error.field);
        if (error.status === 400 && field) return setError(field, { message: error.message }, { shouldFocus: true });
        if (error.status === 404) {
          setMissing(true);
          startRefresh(() => router.refresh());
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  }, () => setSaved(false));

  return (
    <div>
      {!open && (
        <Button type="button" variant={item ? 'outline' : 'primary'} disabled={busy} onClick={() => {
          reset(formValues(item));
          setSaved(false);
          setOpen(true);
        }}>{heading}</Button>
      )}
      {open && (
        <form onSubmit={submit} noValidate className="rounded-xl border border-slate-200 bg-white p-5">
          <fieldset disabled={busy} className="space-y-4">
            <legend className="pb-4 font-semibold">{heading}</legend>
            <LearningField label={`Tên ${kind}`} error={errors.title?.message}>
              {attributes => <input {...attributes} {...register('title')} required />}
            </LearningField>
            <LearningField label="Mô tả" error={errors.description?.message}>
              {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })} rows={3} />}
            </LearningField>
            {kind !== 'lộ trình' && (
              <LearningField label="Thứ tự" error={errors.position?.message}
                help={item ? undefined : 'Để trống để thêm vào cuối danh sách.'}>
                {attributes => (
                  <input {...attributes} {...register('position', {
                    setValueAs: (value: string) => value === '' ? undefined : Number(value),
                  })} type="number" min={1} max={maxLearningPosition} step={1} required={!!item} />
                )}
              </LearningField>
            )}
            {hasProgress && (
              <>
                <LearningField label="Trạng thái" error={errors.status?.message}>
                  {attributes => (
                    <select {...attributes} {...register('status')}>
                      {lessonStatusSchema.options.map(status => <option key={status} value={status}>{lessonStatusLabels[status]}</option>)}
                    </select>
                  )}
                </LearningField>
                <LearningField label="Ghi chú tiến độ" error={errors.progressNote?.message}>
                  {attributes => <textarea {...attributes} {...register('progressNote', { setValueAs: blankToNull })} rows={4} />}
                </LearningField>
              </>
            )}
            {errors.root?.message && <p className="text-sm text-red-700" role="alert">{errors.root.message}</p>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={!!item && !isDirty}>{busy ? 'Đang lưu…' : 'Lưu'}</Button>
              <Button type="button" variant="outline" onClick={() => { setOpen(false); setSaved(false); }}>Hủy</Button>
              {missing && <ButtonLink href="/learning/roadmaps" variant="outline">Tải lại danh sách</ButtonLink>}
            </div>
          </fieldset>
        </form>
      )}
      {saved && <p className="mt-2 text-sm font-medium text-teal-800" role="status">{item ? 'Đã lưu thay đổi.' : 'Đã thêm vào danh sách.'}</p>}
    </div>
  );
}
