'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  actionLogCategoryLabels, actionLogCategorySchema, actionLogCreateSchema, actionLogInputErrorSchema,
  calendarDateFormatter, type ActionLogCreate, type ActionLogDto, type ActionLogUpdate,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useRef, useTransition, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { savePlan } from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';

type ActionOption = { id: string; name: string };
type FormValues = Omit<ActionLogCreate, 'clientRequestId'>;
type FormProps =
  | { log: ActionLogDto; onSave: (log: ActionLogDto) => void; onCancel: () => void }
  | { actions: ActionOption[]; selectedAction?: ActionOption };

const formSchema = actionLogCreateSchema.omit({ clientRequestId: true });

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

export function ActionLogForm({ timeZone, today, canWrite, ...props }: FormProps & {
  timeZone: string; today: string; canWrite: boolean;
}) {
  const log = 'log' in props ? props.log : undefined;
  const selected = 'actions' in props ? props.selectedAction : undefined;
  const router = useRouter();
  const [checkingAccess, checkAccess] = useTransition();
  const requestId = useRef<string | undefined>(undefined);
  const {
    control, handleSubmit, register, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      actionId: log?.actionId ?? selected?.id ?? '',
      logDate: log?.logDate ?? today,
      category: log?.category,
      title: log?.title ?? '',
      content: log?.content ?? '',
      source: log?.source ?? '',
      note: log?.note ?? '',
    },
  });
  const category = useWatch({ control, name: 'category' });
  const writable = canWrite && !checkingAccess;

  const submit = handleSubmit(async input => {
    if (!writable) return;
    if ((!log || dirtyFields.logDate) && input.logDate > calendarDateFormatter(timeZone)(new Date())) {
      setError('logDate', { message: 'Ngày thực hiện phải từ hôm nay trở về trước.' });
      return;
    }
    try {
      if ('log' in props) {
        if (!isDirty) return props.onCancel();
        const patch: ActionLogUpdate = {
          logDate: dirtyFields.logDate ? input.logDate : undefined,
          category: dirtyFields.category ? input.category : undefined,
          title: dirtyFields.title ? input.title : undefined,
          content: dirtyFields.content ? input.content : undefined,
          source: dirtyFields.source ? input.source : undefined,
          note: dirtyFields.note ? input.note : undefined,
        };
        props.onSave(await savePlan<ActionLogDto>(`/action-logs/${props.log.id}`, 'PATCH', patch));
      } else {
        requestId.current ??= crypto.randomUUID();
        const saved = await savePlan<ActionLogDto>('/action-logs', 'POST', { ...input, clientRequestId: requestId.current });
        router.replace(`/action-logs?actionId=${saved.actionId}`);
        router.refresh();
      }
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
            if (Object.hasOwn(formSchema.shape, field)) setError(field as keyof FormValues, { message });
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
        {'actions' in props && !selected ? (
          <Field label="Action" error={errors.actionId?.message}>
            <select className="form-input" required disabled={!writable} aria-invalid={!!errors.actionId} {...register('actionId')}>
              <option value="">Chọn Action</option>
              {props.actions.map(action => <option key={action.id} value={action.id}>{action.name}</option>)}
            </select>
          </Field>
        ) : (
          <div className="space-y-1.5 text-sm">
            <p className="font-semibold">Action</p>
            <p className="wrap-anywhere">{log?.actionName ?? selected?.name}</p>
            <input type="hidden" {...register('actionId')} />
            {errors.actionId?.message && <p role="alert" className="text-red-700">{errors.actionId.message}</p>}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ngày thực hiện" error={errors.logDate?.message}>
            <input type="date" className="form-input" required readOnly={!writable} max={today} defaultValue={log?.logDate ?? today}
              aria-invalid={!!errors.logDate} {...register('logDate')} />
          </Field>
          <Field label="Nhóm" error={errors.category?.message}>
            <select className="form-input" required disabled={!writable} aria-invalid={!!errors.category} {...register('category')}>
              <option value="">Chọn nhóm</option>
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
          {'onCancel' in props
            ? <Button type="button" variant="outline" onClick={props.onCancel}>Hủy</Button>
            : <ButtonLink href={selected ? `/action-logs?actionId=${selected.id}` : '/action-logs'}
              variant="outline">Hủy</ButtonLink>}
        </div>
      </fieldset>
    </form>
  );
}
