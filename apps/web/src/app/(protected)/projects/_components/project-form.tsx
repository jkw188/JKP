'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { projectCreateSchema, projectStatusSchema, type ProjectCreate, type ProjectDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { projectStatusLabels } from './project-display';
import { blankToNull, ProjectField } from './project-field';

const projectFields = ['name', 'description', 'sourceUrl', 'status', 'startDate', 'targetDate'] as const;

export function ProjectForm({ project }: { project?: ProjectDto }) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const defaultValues: ProjectCreate = {
    name: project?.name ?? '', description: project?.description ?? null, sourceUrl: project?.sourceUrl ?? null,
    status: project?.status ?? 'PLANNED',
    startDate: project?.startDate ?? null, targetDate: project?.targetDate ?? null,
  };
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } = useForm<ProjectCreate>({
    resolver: zodResolver(projectCreateSchema),
    defaultValues,
  });
  const href = project ? `/projects/${project.id}` : '/projects';
  const saving = isSubmitting || navigating;
  const submit = handleSubmit(async input => {
    const body = project
      ? Object.fromEntries(projectFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    if (!Object.keys(body).length) return;
    try {
      const saved = await api<ProjectDto>(href, {
        method: project ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      startNavigation(() => {
        router.replace(`/projects/${saved.id}`);
        router.refresh();
      });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        const field = projectFields.find(name => name === error.field);
        if (error.status === 400 && field) return setError(field, { message: error.message });
        if (error.status === 404) startNavigation(() => router.refresh());
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
      <fieldset disabled={saving} className="space-y-5">
        <ProjectField label="Tên dự án" error={errors.name?.message}>
          {attributes => <input {...attributes} {...register('name')} defaultValue={defaultValues.name} required />}
        </ProjectField>
        <ProjectField label="Mô tả" error={errors.description?.message}>
          {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })}
            defaultValue={defaultValues.description ?? ''} rows={4} />}
        </ProjectField>
        <ProjectField label="Nguồn dự án (tùy chọn)" error={errors.sourceUrl?.message}>
          {attributes => <input {...attributes} {...register('sourceUrl', { setValueAs: blankToNull })}
            defaultValue={defaultValues.sourceUrl ?? ''} type="url" placeholder="https://..." />}
        </ProjectField>
        <ProjectField label="Trạng thái" error={errors.status?.message}>
          {attributes => (
            <select {...attributes} {...register('status')} defaultValue={defaultValues.status}>
              {projectStatusSchema.options.map(status => <option key={status} value={status}>{projectStatusLabels[status]}</option>)}
            </select>
          )}
        </ProjectField>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField label="Ngày bắt đầu" error={errors.startDate?.message}>
            {attributes => <input {...attributes} {...register('startDate', { setValueAs: blankToNull })}
              defaultValue={defaultValues.startDate ?? ''} type="date" />}
          </ProjectField>
          <ProjectField label="Ngày dự kiến kết thúc" error={errors.targetDate?.message}>
            {attributes => <input {...attributes} {...register('targetDate', { setValueAs: blankToNull })}
              defaultValue={defaultValues.targetDate ?? ''} type="date" />}
          </ProjectField>
        </div>
      </fieldset>
      {errors.root && <p role="alert" className="mt-4 text-sm text-red-700">{errors.root.message}</p>}
      <div className="workspace-form-actions mt-4">
        <Button type="submit" disabled={saving || (!!project && !isDirty)}>
          {saving ? 'Đang lưu…' : project ? 'Lưu thay đổi' : 'Tạo dự án'}
        </Button>
        <ButtonLink href={href} variant="outline">Hủy</ButtonLink>
      </div>
    </form>
  );
}
