'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  deliverableCreateSchema, projectTaskCreateSchema,
  type DeliverableCreate, type DeliverableDto, type MilestoneDto, type ProjectTaskCreate, type ProjectTaskDto,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { projectItemHref, projectItemKinds, projectItemStatusLabels, type ProjectItemKind } from '@/lib/project-items';
import { blankToNull, ProjectField } from './project-field';

const fields = ['title', 'description', 'status', 'dueDate', 'milestoneId'] as const;
type ProjectItemCreate = ProjectTaskCreate | DeliverableCreate;
type ProjectItem = ProjectTaskDto | DeliverableDto;

export function ProjectItemForm({ projectId, kind, milestones, item }: {
  projectId: string;
  kind: ProjectItemKind;
  milestones: MilestoneDto[];
  item?: ProjectItem;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [unavailable, setUnavailable] = useState(false);
  const { singular, statuses } = projectItemKinds[kind];
  const href = projectItemHref(projectId, kind);
  const path = item ? `${href}/${item.id}` : href;
  const schema = kind === 'tasks' ? projectTaskCreateSchema : deliverableCreateSchema;
  const defaultValues: ProjectItemCreate = {
    title: item?.title ?? '',
    description: item?.description ?? null,
    dueDate: item?.dueDate ?? null,
    milestoneId: item?.milestoneId ?? null,
    status: item?.status ?? (kind === 'tasks' ? 'TODO' : 'PLANNED'),
  };
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } = useForm<ProjectItemCreate>({
    resolver: zodResolver<ProjectItemCreate, unknown, ProjectItemCreate>(schema),
    defaultValues,
  });
  const submit = handleSubmit(async input => {
    setUnavailable(false);
    const body = item ? Object.fromEntries(fields.filter(field => dirtyFields[field]).map(field => [field, input[field]])) : input;
    if (!Object.keys(body).length) return;
    try {
      const saved = await api<ProjectItem>(path, {
        method: item ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      startTransition(() => {
        router.replace(`${href}/${saved.id}`);
        router.refresh();
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        if (error.status === 404) setUnavailable(true);
        const field = fields.find(name => name === error.field);
        if (error.status === 400 && field) return setError(field, { message: error.message });
      }
      setError('root', { message: apiMessage(error) });
    }
  });
  const saving = isSubmitting || refreshing;

  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-2xl rounded-xl border border-slate-200 bg-white p-5">
      <fieldset disabled={saving} className="space-y-5">
        <ProjectField label={`Tên ${singular}`} error={errors.title?.message}>
          {attributes => <input {...attributes} {...register('title')} required />}
        </ProjectField>
        <ProjectField label="Mô tả" error={errors.description?.message}>
          {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })} rows={4} />}
        </ProjectField>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField label="Trạng thái" error={errors.status?.message}>
            {attributes => (
              <select {...attributes} {...register('status')}>
                {statuses.map(status => <option key={status} value={status}>{projectItemStatusLabels[status]}</option>)}
              </select>
            )}
          </ProjectField>
          <ProjectField label="Hạn" error={errors.dueDate?.message}>
            {attributes => <input {...attributes} {...register('dueDate', { setValueAs: blankToNull })}
              defaultValue={defaultValues.dueDate ?? ''} type="date" />}
          </ProjectField>
        </div>
        <ProjectField label="Mốc" error={errors.milestoneId?.message}>
          {attributes => (
            <select {...attributes} {...register('milestoneId', { setValueAs: blankToNull })}>
              <option value="">Không có mốc</option>
              {milestones.map(milestone => <option key={milestone.id} value={milestone.id}>{milestone.name}</option>)}
            </select>
          )}
        </ProjectField>
      </fieldset>
      {errors.root && <p role="alert" className="mt-4 text-sm text-red-700">{errors.root.message}</p>}
      {unavailable && (
        <Button type="button" className="mt-3" variant="outline" disabled={saving}
          onClick={() => startTransition(() => router.refresh())}>Tải lại dữ liệu</Button>
      )}
      <div className="workspace-form-actions mt-4">
        <Button type="submit" disabled={saving || (!!item && !isDirty)}>
          {saving ? 'Đang lưu…' : item ? 'Lưu thay đổi' : `Thêm ${singular}`}
        </Button>
        <ButtonLink href={path} variant="outline">Hủy</ButtonLink>
      </div>
    </form>
  );
}
