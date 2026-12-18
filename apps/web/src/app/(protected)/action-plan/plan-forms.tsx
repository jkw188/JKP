'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  actionCreateSchema, actionFieldInputSchema, actionGoalCreateSchema, periodTypeSchema,
  type ActionCreate, type ActionDto, type ActionFieldDto, type ActionFieldInput, type ActionGoalCreate, type ActionGoalDto,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import type { FormEventHandler, ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { periodLabels, savePlan } from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';

type EditorProps<T> = { item?: T; onSave: (item: T) => void; onCancel: () => void };

function useSaveItem<T extends { id: string }>(path: string, { item, onSave }: EditorProps<T>) {
  const router = useRouter();
  return async (data: object, onError: (message: string) => void) => {
    try {
      onSave(await savePlan<T>(item ? `${path}/${item.id}` : path, item ? 'PATCH' : 'POST', data));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      onError(apiMessage(error));
    }
  };
}

function FormField({ label, error, children }: { label: string; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm">
      <span className="block font-semibold">{label}</span>
      {children}
      {error && <span role="alert" className="block text-red-700">{error}</span>}
    </label>
  );
}

function EditorForm({ title, onSubmit, onCancel, saving, error, size = 'lg', children }: {
  title: string; onSubmit: FormEventHandler<HTMLFormElement>; onCancel: () => void;
  saving: boolean; error?: string; size?: 'md' | 'lg' | 'xl'; children: ReactNode;
}) {
  return (
    <WorkspaceDialog title={title} onClose={onCancel} size={size}>
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={saving} className="space-y-4">
          {children}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="workspace-form-actions">
            <Button type="submit">{saving ? 'Đang lưu…' : 'Lưu'}</Button>
            <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
          </div>
        </fieldset>
      </form>
    </WorkspaceDialog>
  );
}

export function FieldForm(props: EditorProps<ActionFieldDto>) {
  const { item, onCancel } = props;
  const save = useSaveItem('/action-plan/fields', props);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ActionFieldInput>({
    resolver: zodResolver(actionFieldInputSchema), defaultValues: { name: item?.name ?? '' },
  });
  return (
    <EditorForm title={item ? 'Sửa lĩnh vực' : 'Thêm lĩnh vực'} size="md" onCancel={onCancel} saving={isSubmitting}
      error={errors.root?.message} onSubmit={handleSubmit(input => save(input, message => setError('root', { message })))}>
      <FormField label="Tên lĩnh vực" error={errors.name?.message}>
        <input autoFocus className="form-input" aria-invalid={!!errors.name} required {...register('name')} />
      </FormField>
    </EditorForm>
  );
}

function FieldSelect({ fields, required, ...props }: { fields: ActionFieldDto[] } & React.ComponentProps<'select'>) {
  return (
    <select required={required} className="form-input" {...props}>
      <option value="">Chọn lĩnh vực</option>
      {fields.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
    </select>
  );
}

export function GoalForm(props: EditorProps<ActionGoalDto> & { fields: ActionFieldDto[] }) {
  const { item, fields, onCancel } = props;
  const save = useSaveItem('/action-plan/goals', props);
  const {
    register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<ActionGoalCreate>({
    resolver: zodResolver(actionGoalCreateSchema), defaultValues: { name: item?.name ?? '', fieldId: item?.fieldId ?? '' },
  });
  const submit = handleSubmit(input => {
    if (item && !isDirty) return onCancel();
    const data = item ? {
      name: dirtyFields.name ? input.name : undefined,
      fieldId: dirtyFields.fieldId ? input.fieldId : undefined,
    } : input;
    return save(data, message => setError('root', { message }));
  });
  return (
    <EditorForm title={item ? 'Sửa mục tiêu' : 'Thêm mục tiêu'} size="lg" onCancel={onCancel} saving={isSubmitting}
      error={errors.root?.message} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên mục tiêu" error={errors.name?.message}>
          <input autoFocus className="form-input" aria-invalid={!!errors.name} required {...register('name')} />
        </FormField>
        <FormField label="Lĩnh vực" error={errors.fieldId?.message}>
          <FieldSelect fields={fields} required aria-invalid={!!errors.fieldId} {...register('fieldId')} />
        </FormField>
      </div>
    </EditorForm>
  );
}

function blankToNull(value: string | null | undefined) {
  return value?.trim() || null;
}

export function ActionForm(props: EditorProps<ActionDto> & { fields: ActionFieldDto[]; goals: ActionGoalDto[] }) {
  const { item, fields, goals, onCancel } = props;
  const save = useSaveItem('/action-plan/actions', props);
  const {
    control, register, setValue, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<ActionCreate>({
    resolver: zodResolver(actionCreateSchema),
    defaultValues: {
      name: item?.name ?? '', fieldId: item?.fieldId ?? '', goalId: item?.goalId ?? null,
      note: item?.note ?? null, blockLabel: item?.blockLabel ?? null,
      targets: Object.fromEntries(periodTypeSchema.options.map(type => [type, item?.targets[type] ?? null])),
    },
  });
  const fieldId = useWatch({ control, name: 'fieldId' });
  const fieldGoals = goals.filter(goal => goal.fieldId === fieldId);
  const submit = handleSubmit(input => {
    if (item && !isDirty) return onCancel();
    const targetTypes = periodTypeSchema.options.filter(type => dirtyFields.targets?.[type]);
    const data = item ? {
      name: dirtyFields.name ? input.name : undefined,
      fieldId: dirtyFields.fieldId ? input.fieldId : undefined,
      goalId: dirtyFields.goalId ? input.goalId : undefined,
      note: dirtyFields.note ? input.note : undefined,
      blockLabel: dirtyFields.blockLabel ? input.blockLabel : undefined,
      targets: targetTypes.length ? Object.fromEntries(targetTypes.map(type => [type, input.targets?.[type]])) : undefined,
    } : input;
    return save(data, message => setError('root', { message }));
  });

  return (
    <EditorForm title={item ? 'Sửa Action' : 'Thêm Action'} size="xl" onCancel={onCancel} saving={isSubmitting}
      error={errors.root?.message} onSubmit={submit}>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên Action" error={errors.name?.message}>
          <input autoFocus className="form-input" aria-invalid={!!errors.name} required {...register('name')} />
        </FormField>
        <FormField label="Block" error={errors.blockLabel?.message}>
          <input className="form-input" {...register('blockLabel', { setValueAs: blankToNull })} />
        </FormField>
        <FormField label="Lĩnh vực" error={errors.fieldId?.message}>
          <FieldSelect fields={fields} required aria-invalid={!!errors.fieldId}
            {...register('fieldId', { onChange: () => setValue('goalId', null, { shouldDirty: true }) })} />
        </FormField>
        <FormField label="Mục tiêu" error={errors.goalId?.message}>
          <select className="form-input" {...register('goalId', { setValueAs: blankToNull })}>
            <option value="">Không gắn mục tiêu</option>
            {fieldGoals.map(goal => <option key={goal.id} value={goal.id}>{goal.name}</option>)}
          </select>
        </FormField>
      </div>
      <FormField label="Ghi chú" error={errors.note?.message}>
        <textarea rows={2} className="form-input" {...register('note', { setValueAs: blankToNull })} />
      </FormField>
      <fieldset className="rounded-lg border border-slate-200 px-4 pb-3.5 pt-2">
        <legend className="px-1 text-sm font-semibold">Chỉ tiêu</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {periodTypeSchema.options.map(type => (
            <FormField key={type} label={periodLabels[type]} error={errors.targets?.[type]?.message}>
              <input className="form-input" {...register(`targets.${type}`, { setValueAs: blankToNull })} />
            </FormField>
          ))}
        </div>
      </fieldset>
    </EditorForm>
  );
}
