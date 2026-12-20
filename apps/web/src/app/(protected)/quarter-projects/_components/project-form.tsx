'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { formatCalendarDateVn, quarterProjectCreateSchema, type PlanPeriodDto, type QuarterProjectCreate, type QuarterProjectDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { PeriodDates } from './period-dates';

const projectFields = ['code', 'name', 'objective', 'fieldId', 'quarterPeriodId'] as const;

export function ProjectForm({ periods, fields, project }: {
  periods: PlanPeriodDto[];
  fields: { id: string; name: string }[];
  project?: QuarterProjectDto;
}) {
  const router = useRouter();
  const linking = project?.status === 'UNLINKED';
  const fieldRequired = !project || linking || Boolean(project.fieldId);
  const fixedPeriod = linking || Boolean(project?.threeYearPlan);
  const [isNavigating, startTransition] = useTransition();
  const {
    control, register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<QuarterProjectCreate>({
    resolver: zodResolver(fieldRequired ? quarterProjectCreateSchema : quarterProjectCreateSchema.extend({
      fieldId: quarterProjectCreateSchema.shape.fieldId.or(z.literal('')),
    })),
    defaultValues: {
      code: project?.code ?? '',
      name: project?.name ?? '',
      objective: project?.objective ?? '',
      fieldId: project?.fieldId ?? '',
      quarterPeriodId: project?.quarterPeriodId ?? '',
    },
  });
  const quarterPeriodId = useWatch({ control, name: 'quarterPeriodId' });
  const selectedPeriod = periods.find(period => period.id === quarterPeriodId);
  const projectHref = project ? `/quarter-projects/${project.id}` : '/quarter-projects';
  const cancelHref = linking ? '/quarter-projects' : projectHref;
  const saving = isSubmitting || isNavigating;

  const submit = handleSubmit(async input => {
    if (project && !isDirty) return;
    const body = project && !linking
      ? Object.fromEntries(projectFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    try {
      const saved = await api<QuarterProjectDto>(linking ? `${projectHref}/link` : projectHref, {
        method: project && !linking ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      startTransition(() => {
        router.replace(linking ? '/quarter-projects' : `/quarter-projects/${saved.id}`);
        router.refresh();
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      if (error instanceof ApiError) {
        if (error.field === 'quarterPeriodId' || error.field === 'fieldId') {
          setError(error.field, { message: error.message }, { shouldFocus: true });
          return;
        }
        if (error.status === 409) {
          setError('code', { message: error.message }, { shouldFocus: true });
          return;
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  if (periods.length === 0) {
    return (
      <div className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-sm text-slate-700">Lịch kế hoạch của tài khoản chưa có kỳ quý.</p>
        <ButtonLink href={cancelHref} variant="outline">Quay lại</ButtonLink>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
      <fieldset disabled={saving} className="space-y-5">
        <div>
          <label htmlFor="project-field" className="mb-2 block text-sm font-semibold">Lĩnh vực</label>
          <select id="project-field" className="form-input" required={fieldRequired} {...register('fieldId')} aria-invalid={!!errors.fieldId}>
            <option value="" disabled={fieldRequired}>Chọn lĩnh vực</option>
            {fields.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
          </select>
          {fieldRequired && !fields.length && <p className="mt-1 text-sm text-slate-700">Thêm lĩnh vực trong Action Plan để tạo dự án.</p>}
          {errors.fieldId && <p className="mt-1 text-sm text-red-700">{errors.fieldId.message}</p>}
        </div>
        <div>
          <label htmlFor="project-code" className="mb-2 block text-sm font-semibold">Mã dự án</label>
          <input id="project-code" className="form-input" required {...register('code')}
            aria-invalid={!!errors.code} aria-describedby={errors.code ? 'project-code-error' : undefined} />
          {errors.code && <p id="project-code-error" className="mt-1 text-sm text-red-700">{errors.code.message}</p>}
        </div>
        <div>
          <label htmlFor="project-name" className="mb-2 block text-sm font-semibold">Tên dự án</label>
          <input id="project-name" className="form-input" required {...register('name')}
            aria-invalid={!!errors.name} aria-describedby={errors.name ? 'project-name-error' : undefined} />
          {errors.name && <p id="project-name-error" className="mt-1 text-sm text-red-700">{errors.name.message}</p>}
        </div>
        <div>
          <label htmlFor="project-objective" className="mb-2 block text-sm font-semibold">Mục tiêu quý</label>
          <textarea id="project-objective" rows={4} className="form-input" required {...register('objective')}
            aria-invalid={!!errors.objective} aria-describedby={errors.objective ? 'project-objective-error' : undefined} />
          {errors.objective && <p id="project-objective-error" className="mt-1 text-sm text-red-700">{errors.objective.message}</p>}
        </div>
        <div>
          {fixedPeriod ? <p className="mb-2 text-sm font-semibold">Kỳ quý</p>
            : <label htmlFor="project-period" className="mb-2 block text-sm font-semibold">Kỳ quý</label>}
          <div className="flex flex-wrap items-center gap-3">
            {fixedPeriod ? (
              <><input type="hidden" {...register('quarterPeriodId')} /><span>{project?.quarterLabel}</span></>
            ) : <select id="project-period" className="form-input sm:w-60" required {...register('quarterPeriodId')}
              aria-invalid={!!errors.quarterPeriodId}
              aria-describedby={errors.quarterPeriodId ? 'project-period-error' : 'project-period-dates'}>
              <option value="">Chọn kỳ quý</option>
              {periods.map(period => <option key={period.id} value={period.id}>
                {period.label} · {formatCalendarDateVn(period.startDate)}
              </option>)}
            </select>}
            <p id="project-period-dates" aria-live="polite" className="text-sm text-slate-700">
              {selectedPeriod && <PeriodDates {...selectedPeriod} />}
            </p>
          </div>
          {errors.quarterPeriodId && <p id="project-period-error" className="mt-1 text-sm text-red-700">{errors.quarterPeriodId.message}</p>}
        </div>
      </fieldset>
      {errors.root && <p role="alert" className="mt-4 text-sm text-red-700">{errors.root.message}</p>}
      <div className="workspace-form-actions mt-4">
        <Button type="submit" disabled={saving || (fieldRequired && !fields.length) || (!!project && !isDirty)}>
          {saving ? 'Đang lưu…' : linking ? 'Liên kết dự án' : project ? 'Lưu thay đổi' : 'Tạo dự án'}
        </Button>
        <ButtonLink href={cancelHref} variant="outline">Hủy</ButtonLink>
      </div>
    </form>
  );
}
