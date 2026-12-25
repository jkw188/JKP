'use client';

import { Pencil, Plus } from 'lucide-react';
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
import { useToast } from '@/components/ui/toast';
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
const blankToNull = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value : null);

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
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-[#a2b0cc]">{label}</label>
      {children({
        id, className: 'form-input', 'aria-invalid': !!error,
        'aria-describedby': error ? `${id}-error` : help ? `${id}-help` : undefined,
      })}
      {error
        ? <p id={`${id}-error`} className="mt-1 text-xs text-[#e76f78]" role="alert">{error}</p>
        : help && <p id={`${id}-help`} className="mt-1 text-xs text-[#99a8c6]">{help}</p>}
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
  triggerLabel,
  triggerAriaLabel,
  openInDialog = false,
  asRowAction = false,
}: {
  kind: 'lộ trình' | 'môn học' | 'bài học';
  path: string;
  item?: LearningItem;
  quarterProjects?: LearningQuarterProjectRef[];
  defaultQuarterProjectIds?: string[];
  triggerClassName?: string;
  triggerLabel?: string;
  triggerAriaLabel?: string;
  openInDialog?: boolean;
  asRowAction?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [refreshing, startRefresh] = useTransition();
  const hasProgress = !!item && 'status' in item;
  const isInline = hasProgress && !openInDialog;
  const isRoadmap = kind === 'lộ trình';
  const [open, setOpen] = useState(isInline);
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
      toast.success(item ? `Đã lưu thay đổi ${kind}.` : `Đã thêm ${kind} mới.`);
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
      if (!isInline) setOpen(false);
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
  });

  function close() {
    if (isInline) {
      reset(formValues(item));
      return;
    }
    setOpen(false);
  }

  function openModal() {
    reset(formValues(item));
    setSelectedQuarterIds(initialQuarterIds(item, defaultQuarterProjectIds));
    setOpen(true);
  }

  const form = (
    <form onSubmit={submit} noValidate>
      <fieldset disabled={busy} aria-label={heading} className="space-y-4">
        {isInline && (
          <div className="section-head mb-0">
            <h2 className="section-title-accent">{heading}</h2>
            {hasAnyChanges && <span className="badge badge-warn">Có thay đổi chưa lưu</span>}
          </div>
        )}
        <div className={kind !== 'lộ trình' ? 'grid gap-4 sm:grid-cols-2' : undefined}>
          <LearningField label={`Tên ${kind}`} error={errors.title?.message}>
            {attributes => <input {...attributes} {...register('title')} required />}
          </LearningField>
          {kind !== 'lộ trình' && (
            <LearningField label="Thứ tự" error={errors.position?.message}
              help={item ? undefined : 'Để trống để thêm vào cuối danh sách.'}>
              {attributes => (
                <input {...attributes} {...register('position', {
                  setValueAs: (value: unknown) => (value === '' || value == null ? undefined : Number(value)),
                })} type="number" min={1} max={maxLearningPosition} step={1} required={!!item} className="form-input font-mono tabular-nums" />
              )}
            </LearningField>
          )}
        </div>
        <LearningField label="Mô tả" error={errors.description?.message}>
          {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })} rows={3} placeholder="Thêm mô tả ngắn gọn…" />}
        </LearningField>

        {isRoadmap && quarterProjects.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#a2b0cc]">Liên kết dự án quý</span>
              <span className="badge badge-mono">{selectedQuarterIds.length} dự án quý</span>
            </div>
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-[4px] border border-[#414b69] bg-[#262d46] p-2">
              {quarterProjects.map(project => {
                const checked = selectedQuarterIds.includes(project.id);
                return (
                  <label
                    key={project.id}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-[3px] border px-2.5 py-1.5 text-xs transition-colors ${
                      checked
                        ? 'border-[#64c5eb]/45 bg-[#64c5eb]/14 text-[#f1f5fb]'
                        : 'border-transparent bg-[#2e3651] text-[#a2b0cc] hover:border-[#414b69] hover:text-[#f1f5fb]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-[#64c5eb]"
                      checked={checked}
                      onChange={() => toggleQuarterProject(project.id)}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {project.quarterLabel}
                      {project.name ? ` · ${project.name}` : ''}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[#99a8c6] tabular-nums">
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
              {attributes => <textarea {...attributes} {...register('progressNote', { setValueAs: blankToNull })} rows={3} placeholder="Ghi chú kết quả, tài liệu tham khảo…" />}
            </LearningField>
          </div>
        )}
        {errors.root?.message && <p className="text-xs text-[#e76f78]" role="alert">{errors.root.message}</p>}
        <div className="workspace-form-actions bg-transparent! pt-3">
          <Button type="submit" disabled={!!item && !hasAnyChanges}>
            {busy ? 'Đang lưu…' : item ? 'Lưu thay đổi' : 'Lưu'}
          </Button>
          {isInline ? (
            <Button type="button" variant="outline" disabled={!hasAnyChanges || busy} onClick={close}>Hoàn tác</Button>
          ) : (
            <Button type="button" variant="outline" onClick={close}>Hủy</Button>
          )}
          {missing && <ButtonLink href="/learning/roadmaps" variant="outline">Tải lại danh sách</ButtonLink>}
        </div>
      </fieldset>
    </form>
  );

  const defaultButtonContent = !item ? (
    <>
      <Plus size={15} aria-hidden="true" />
      {triggerLabel ?? (kind === 'lộ trình' ? 'Tạo lộ trình' : heading)}
    </>
  ) : (
    <>
      <Pencil size={14} aria-hidden="true" />
      {triggerLabel ?? heading}
    </>
  );

  return (
    <>
      {!isInline && (
        asRowAction ? (
          <button
            type="button"
            className={triggerClassName ?? 'row-action'}
            aria-label={triggerAriaLabel}
            disabled={busy || open}
            onClick={openModal}
          >
            {triggerLabel ?? 'Sửa'}
          </button>
        ) : (
          <Button
            type="button"
            variant={item ? 'outline' : 'primary'}
            className={triggerClassName}
            aria-label={triggerAriaLabel}
            disabled={busy || open}
            onClick={openModal}
          >
            {defaultButtonContent}
          </Button>
        )
      )}
      {open && (isInline ? form : <WorkspaceDialog title={heading} size="md" onClose={close}>{form}</WorkspaceDialog>)}
    </>
  );
}
