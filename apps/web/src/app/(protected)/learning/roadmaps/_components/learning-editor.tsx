'use client';

import { Plus } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  formatCalendarDateVn, lessonCreateSchema, lessonStatusSchema, lessonUpdateSchema, maxLearningPosition,
  type LearningQuarterProjectRef, type LessonDto, type RoadmapDto, type SubjectDto,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button, ButtonLink } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';
import { lessonStatusLabels } from './learning-display';

const editorSchema = lessonCreateSchema.extend({
  status: lessonUpdateSchema.shape.status,
  progressNote: lessonUpdateSchema.shape.progressNote,
});
type EditorInput = z.infer<typeof editorSchema>;
type LearningItem = RoadmapDto | SubjectDto | LessonDto;
const editFields = ['title', 'description', 'position', 'status', 'progressNote'] as const;
const blankToNull = (value: unknown) => typeof value === 'string' && value.trim() !== '' ? value : null;

function formValues(item?: LearningItem): EditorInput {
  return {
    title: item?.title ?? '',
    description: item?.description ?? null,
    ...(item && 'position' in item ? { position: item.position } : {}),
    ...(item && 'status' in item ? { status: item.status, progressNote: item.progressNote } : {}),
  };
}

function initialQuarterIds(item?: LearningItem, defaults: string[] = []): string[] {
  if (item && 'quarterProjectIds' in item) return [...item.quarterProjectIds];
  return [...defaults];
}

function sameIdSet(a: string[], b: string[]) {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every(id => setA.has(id));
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

export function LearningEditor({
  kind,
  path,
  item,
  quarterProjects = [],
  defaultQuarterProjectIds = [],
  triggerClassName,
}: {
  kind: 'lộ trình' | 'môn học' | 'bài học';
  path: string;
  item?: LearningItem;
  quarterProjects?: LearningQuarterProjectRef[];
  defaultQuarterProjectIds?: string[];
  triggerClassName?: string;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const hasProgress = !!item && 'status' in item;
  const isRoadmap = kind === 'lộ trình';
  const [open, setOpen] = useState(hasProgress);
  const [saved, setSaved] = useState(false);
  const [missing, setMissing] = useState(false);
  const [selectedQuarterIds, setSelectedQuarterIds] = useState<string[]>(() => initialQuarterIds(item, defaultQuarterProjectIds));
  const heading = `${item ? 'Sửa' : 'Thêm'} ${kind}`;
  const { register, handleSubmit, reset, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } =
    useForm<EditorInput>({ resolver: zodResolver(editorSchema), defaultValues: formValues(item) });

  const originalQuarterIds = initialQuarterIds(item, defaultQuarterProjectIds);
  const quarterLinksDirty = isRoadmap && !sameIdSet(selectedQuarterIds, originalQuarterIds);
  const hasAnyChanges = isDirty || quarterLinksDirty;
  const busy = isSubmitting || refreshing;

  function toggleQuarterProject(id: string) {
    setSelectedQuarterIds(previous => (
      previous.includes(id) ? previous.filter(itemId => itemId !== id) : [...previous, id]
    ));
  }

  const submit = handleSubmit(async input => {
    setSaved(false);
    setMissing(false);
    if (item && 'position' in item && input.position === undefined) {
      return setError('position', { message: 'Nhập thứ tự.' }, { shouldFocus: true });
    }
    const baseBody = item
      ? Object.fromEntries(editFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    const body = isRoadmap && (!item || quarterLinksDirty)
      ? { ...baseBody, quarterProjectIds: selectedQuarterIds }
      : baseBody;
    if (item && Object.keys(body).length === 0) return;

    try {
      const result = await api<LearningItem>(path, {
        method: item ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!item && kind !== 'bài học') {
        startRefresh(() => {
          router.push(`${path}/${result.id}`);
          router.refresh();
        });
        return;
      }
      reset(formValues(item ? result : undefined));
      if (isRoadmap) {
        setSelectedQuarterIds(initialQuarterIds(item ? result : undefined, defaultQuarterProjectIds));
      }
      setSaved(true);
      if (!hasProgress) setOpen(false);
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

  function close() {
    setOpen(false);
    setSaved(false);
  }

  const form = (
    <form onSubmit={submit} noValidate className={hasProgress ? 'rounded-xl border border-slate-200 bg-white p-5' : undefined}>
      <fieldset disabled={busy} className="space-y-4">
        {hasProgress && <legend className="pb-4 font-semibold">{heading}</legend>}
        <div className={kind !== 'lộ trình' ? 'grid gap-4 sm:grid-cols-2' : undefined}>
          <LearningField label={`Tên ${kind}`} error={errors.title?.message}>
            {attributes => <input {...attributes} {...register('title')} required />}
          </LearningField>
          {kind !== 'lộ trình' && (
            <LearningField label="Thứ tự" error={errors.position?.message}
              help={item ? undefined : 'Để trống để thêm vào cuối danh sách.'}>
              {attributes => (
                <input {...attributes} {...register('position', {
                  setValueAs: (value: unknown) => value === '' || value == null ? undefined : Number(value),
                })} type="number" min={1} max={maxLearningPosition} step={1} required={!!item} />
              )}
            </LearningField>
          )}
        </div>
        <LearningField label="Mô tả" error={errors.description?.message}>
          {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })} rows={3} />}
        </LearningField>

        {isRoadmap && quarterProjects.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">Liên kết dự án quý</span>
              <span className="text-xs text-slate-500">Đã chọn {selectedQuarterIds.length} dự án quý</span>
            </div>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
              {quarterProjects.map(project => {
                const checked = selectedQuarterIds.includes(project.id);
                return (
                  <label
                    key={project.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      checked
                        ? 'border-teal-300 bg-teal-50/80 text-teal-950'
                        : 'border-transparent bg-white text-slate-700 hover:border-slate-200'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-teal-700"
                      checked={checked}
                      onChange={() => toggleQuarterProject(project.id)}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {project.quarterLabel}
                      {project.name ? ` · ${project.name}` : ''}
                    </span>
                    <span className="shrink-0 tabular-nums text-[11px] text-slate-500">
                      {formatCalendarDateVn(project.startDate)} – {formatCalendarDateVn(project.endDate)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {hasProgress && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LearningField label="Trạng thái" error={errors.status?.message}>
              {attributes => (
                <select {...attributes} {...register('status')}>
                  {lessonStatusSchema.options.map(status => <option key={status} value={status}>{lessonStatusLabels[status]}</option>)}
                </select>
              )}
            </LearningField>
            <LearningField label="Ghi chú tiến độ" error={errors.progressNote?.message}>
              {attributes => <textarea {...attributes} {...register('progressNote', { setValueAs: blankToNull })} rows={3} />}
            </LearningField>
          </div>
        )}
        {errors.root?.message && <p className="text-sm text-red-700" role="alert">{errors.root.message}</p>}
        <div className="workspace-form-actions">
          <Button type="submit" disabled={!!item && !hasAnyChanges}>{busy ? 'Đang lưu…' : 'Lưu'}</Button>
          <Button type="button" variant="outline" onClick={close}>Hủy</Button>
          {missing && <ButtonLink href="/learning/roadmaps" variant="outline">Tải lại danh sách</ButtonLink>}
        </div>
      </fieldset>
    </form>
  );

  return (
    <div>
      {(!open || !hasProgress) && (
        <Button
          type="button"
          variant={item ? 'outline' : 'primary'}
          className={triggerClassName}
          disabled={busy || open}
          onClick={() => {
            reset(formValues(item));
            setSelectedQuarterIds(initialQuarterIds(item, defaultQuarterProjectIds));
            setSaved(false);
            setOpen(true);
          }}
        >
          {!item && kind === 'lộ trình' ? <><Plus size={15} aria-hidden="true" /> Tạo lộ trình</> : heading}
        </Button>
      )}
      {open && (hasProgress ? form : <WorkspaceDialog title={heading} onClose={close}>{form}</WorkspaceDialog>)}
      {saved && <p className="mt-2 text-sm font-medium text-teal-800" role="status">{item ? 'Đã lưu thay đổi.' : 'Đã thêm vào danh sách.'}</p>}
    </div>
  );
}
