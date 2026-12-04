'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { milestoneCreateSchema, milestoneStatusSchema, type MilestoneCreate, type MilestoneDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { ProjectDate, projectStatusLabels, StatusLabel } from './project-display';
import { blankToNull, ProjectField } from './project-field';

const milestoneFields = ['name', 'description', 'status', 'dueDate'] as const;

function MilestoneForm({ projectId, milestone, onCancel, onSaved, onUnavailable }: {
  projectId: string;
  milestone?: MilestoneDto;
  onCancel: () => void;
  onSaved: () => void;
  onUnavailable: (message: string) => void;
}) {
  const router = useRouter();
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } = useForm<MilestoneCreate>({
    resolver: zodResolver(milestoneCreateSchema),
    defaultValues: {
      name: milestone?.name ?? '', description: milestone?.description ?? null,
      status: milestone?.status ?? 'PLANNED', dueDate: milestone?.dueDate ?? null,
    },
  });
  const submit = handleSubmit(async input => {
    const path = `/projects/${projectId}/milestones`;
    const body = milestone
      ? Object.fromEntries(milestoneFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    if (!Object.keys(body).length) return;
    try {
      await api<MilestoneDto>(milestone ? `${path}/${milestone.id}` : path, {
        method: milestone ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      onSaved();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        if (error.status === 404) return onUnavailable(error.message);
        const field = milestoneFields.find(name => name === error.field);
        if (error.status === 400 && field) return setError(field, { message: error.message });
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="mt-4 rounded-xl border border-slate-200 bg-white p-5"
      aria-labelledby="milestone-form-heading">
      <h3 id="milestone-form-heading" className="text-base font-semibold">{milestone ? 'Sửa mốc' : 'Thêm mốc'}</h3>
      <fieldset disabled={isSubmitting} className="mt-4 space-y-5">
        <ProjectField label="Tên mốc" error={errors.name?.message}>
          {attributes => <input {...attributes} {...register('name')} required autoFocus />}
        </ProjectField>
        <ProjectField label="Mô tả" error={errors.description?.message}>
          {attributes => <textarea {...attributes} {...register('description', { setValueAs: blankToNull })} rows={3} />}
        </ProjectField>
        <div className="grid gap-5 sm:grid-cols-2">
          <ProjectField label="Trạng thái" error={errors.status?.message}>
            {attributes => (
              <select {...attributes} {...register('status')}>
                {milestoneStatusSchema.options.map(status => <option key={status} value={status}>{projectStatusLabels[status]}</option>)}
              </select>
            )}
          </ProjectField>
          <ProjectField label="Hạn" error={errors.dueDate?.message}>
            {attributes => <input {...attributes} {...register('dueDate', { setValueAs: blankToNull })} type="date" />}
          </ProjectField>
        </div>
      </fieldset>
      {errors.root && <p role="alert" className="mt-4 text-sm text-red-700">{errors.root.message}</p>}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="submit" disabled={isSubmitting || (!!milestone && !isDirty)}>{isSubmitting ? 'Đang lưu…' : 'Lưu mốc'}</Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>Hủy</Button>
      </div>
    </form>
  );
}

export function MilestonesPanel({ projectId, milestones, canWrite }: {
  projectId: string;
  milestones: MilestoneDto[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [form, setForm] = useState<'new' | MilestoneDto | null>(null);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  function openForm(next: 'new' | MilestoneDto) {
    setNotice(null);
    setForm(next);
  }

  function refreshList(message: string, error = false) {
    setNotice({ message, error });
    setForm(null);
    startRefresh(() => router.refresh());
  }

  return (
    <section className="mt-9" aria-labelledby="milestones-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="milestones-heading" className="text-xl font-semibold">Các mốc</h2>
        {canWrite && <Button type="button" onClick={() => openForm('new')} disabled={!!form || refreshing}>Thêm mốc</Button>}
      </div>
      {canWrite && form && (
        <MilestoneForm projectId={projectId} milestone={form === 'new' ? undefined : form}
          onCancel={() => setForm(null)} onSaved={() => refreshList('Đã lưu mốc.')}
          onUnavailable={message => refreshList(message, true)} />
      )}
      {notice && (
        <p className={`mt-4 text-sm ${notice.error ? 'text-red-700' : 'text-teal-800'}`} role={notice.error ? 'alert' : 'status'}>
          {notice.message}
        </p>
      )}
      <div aria-busy={refreshing} className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {milestones.length === 0 ? (
          <p className="p-5 text-sm text-slate-700">Dự án chưa có mốc.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Tên mốc</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                <th scope="col" className="px-4 py-3">Hạn</th>
                {canWrite && <th scope="col" className="px-4 py-3"><span className="sr-only">Thao tác</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {milestones.map(milestone => (
                <tr key={milestone.id}>
                  <td className="min-w-36 px-4 py-3 wrap-break-word">
                    <span className="font-semibold">{milestone.name}</span>
                    {milestone.description && <p className="mt-1 whitespace-pre-wrap text-slate-600">{milestone.description}</p>}
                  </td>
                  <td className="px-4 py-3"><StatusLabel status={milestone.status} /></td>
                  <td className="px-4 py-3"><ProjectDate value={milestone.dueDate} /></td>
                  {canWrite && (
                    <td className="px-4 py-3 text-right">
                      <Button type="button" variant="outline" aria-label={`Sửa mốc ${milestone.name}`}
                        onClick={() => openForm(milestone)} disabled={!!form || refreshing}>Sửa</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
