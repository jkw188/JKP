'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  actionCreateSchema, actionFieldInputSchema, actionGoalCreateSchema,
  type ActionCreate, type ActionDto, type ActionFieldDto, type ActionFieldInput, type ActionGoalCreate, type ActionGoalDto,
} from '@jkp/contracts';
import { Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEventHandler, type ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { deletePlan, periodColumnHeaders, periodColumnOrder, periodLabels, savePlan } from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';

type EditorProps<T> = {
  item?: T;
  onSave: (item: T) => void;
  onDelete?: (id: string) => void;
  onCancel: () => void;
};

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

function useDeleteItem(path: string, id?: string, onDelete?: (id: string) => void) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function remove(onError: (message: string) => void) {
    if (!id || !onDelete) return;
    setDeleting(true);
    try {
      await deletePlan<{ id: string }>(`${path}/${id}`);
      onDelete(id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setConfirming(false);
      onError(apiMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  return { deleting, confirming, setConfirming, remove };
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

function EditorForm({
  title, onSubmit, onCancel, saving, error, size = 'lg', deleteControl, children,
}: {
  title: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  onCancel: () => void;
  saving: boolean;
  error?: string;
  size?: 'md' | 'lg' | 'xl';
  deleteControl?: ReactNode;
  children: ReactNode;
}) {
  return (
    <WorkspaceDialog title={title} onClose={onCancel} size={size}>
      <form noValidate onSubmit={onSubmit}>
        <fieldset disabled={saving} className="space-y-4">
          {children}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="workspace-form-actions justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit">{saving ? 'Đang lưu…' : 'Lưu'}</Button>
              <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
            </div>
            {deleteControl}
          </div>
        </fieldset>
      </form>
    </WorkspaceDialog>
  );
}

function DeleteConfirmControl({
  label, confirming, deleting, onStart, onConfirm, onCancel,
}: {
  label: string;
  confirming: boolean;
  deleting: boolean;
  onStart: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!confirming) {
    return (
      <Button type="button" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50" onClick={onStart}>
        <Trash2 size={14} aria-hidden="true" /> Xóa {label}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-medium text-red-700">Xác nhận xóa {label}?</span>
      <Button type="button" className="bg-red-700 hover:bg-red-800" disabled={deleting} onClick={onConfirm}>
        {deleting ? 'Đang xóa…' : 'Xóa ngay'}
      </Button>
      <Button type="button" variant="outline" disabled={deleting} onClick={onCancel}>Giữ lại</Button>
    </div>
  );
}

export function FieldForm(props: EditorProps<ActionFieldDto>) {
  const { item, onCancel, onDelete } = props;
  const save = useSaveItem('/action-plan/fields', props);
  const del = useDeleteItem('/action-plan/fields', item?.id, onDelete);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ActionFieldInput>({
    resolver: zodResolver(actionFieldInputSchema), defaultValues: { name: item?.name ?? '' },
  });
  return (
    <EditorForm
      title={item ? 'Sửa lĩnh vực' : 'Thêm lĩnh vực'}
      size="md"
      onCancel={onCancel}
      saving={isSubmitting || del.deleting}
      error={errors.root?.message}
      onSubmit={handleSubmit(input => save(input, message => setError('root', { message })))}
      deleteControl={item && onDelete ? (
        <DeleteConfirmControl
          label="lĩnh vực"
          confirming={del.confirming}
          deleting={del.deleting}
          onStart={() => del.setConfirming(true)}
          onCancel={() => del.setConfirming(false)}
          onConfirm={() => void del.remove(message => setError('root', { message }))}
        />
      ) : undefined}
    >
      <FormField label="Tên lĩnh vực (Field)" error={errors.name?.message}>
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

export function GoalForm(props: EditorProps<ActionGoalDto> & { fields: ActionFieldDto[]; defaultFieldId?: string }) {
  const { item, fields, defaultFieldId, onCancel, onDelete } = props;
  const save = useSaveItem('/action-plan/goals', props);
  const del = useDeleteItem('/action-plan/goals', item?.id, onDelete);
  const {
    register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<ActionGoalCreate>({
    resolver: zodResolver(actionGoalCreateSchema),
    defaultValues: { name: item?.name ?? '', fieldId: item?.fieldId ?? defaultFieldId ?? '' },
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
    <EditorForm
      title={item ? 'Sửa mục tiêu (GOAL)' : 'Thêm mục tiêu (GOAL)'}
      size="lg"
      onCancel={onCancel}
      saving={isSubmitting || del.deleting}
      error={errors.root?.message}
      onSubmit={submit}
      deleteControl={item && onDelete ? (
        <DeleteConfirmControl
          label="mục tiêu"
          confirming={del.confirming}
          deleting={del.deleting}
          onStart={() => del.setConfirming(true)}
          onCancel={() => del.setConfirming(false)}
          onConfirm={() => void del.remove(message => setError('root', { message }))}
        />
      ) : undefined}
    >
      <div className="space-y-4">
        <FormField label="Lĩnh vực (Field)" error={errors.fieldId?.message}>
          <FieldSelect fields={fields} required aria-invalid={!!errors.fieldId} {...register('fieldId')} />
        </FormField>
        <FormField label="Nội dung mục tiêu (có thể xuống dòng nhiều ý)" error={errors.name?.message}>
          <textarea autoFocus rows={4} className="form-input" aria-invalid={!!errors.name} required
            placeholder="- Mục tiêu 1&#10;- Mục tiêu 2" {...register('name')} />
        </FormField>
      </div>
    </EditorForm>
  );
}

function blankToNull(value: string | null | undefined) {
  return value?.trim() || null;
}

export function ActionForm(props: EditorProps<ActionDto> & {
  fields: ActionFieldDto[];
  goals: ActionGoalDto[];
  defaultFieldId?: string;
  defaultGoalId?: string | null;
}) {
  const { item, fields, goals, defaultFieldId, defaultGoalId, onCancel, onDelete } = props;
  const save = useSaveItem('/action-plan/actions', props);
  const del = useDeleteItem('/action-plan/actions', item?.id, onDelete);
  const {
    control, register, setValue, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting },
  } = useForm<ActionCreate>({
    resolver: zodResolver(actionCreateSchema),
    defaultValues: {
      name: item?.name ?? '',
      fieldId: item?.fieldId ?? defaultFieldId ?? '',
      goalId: item?.goalId ?? defaultGoalId ?? null,
      note: item?.note ?? null,
      blockLabel: item?.blockLabel ?? null,
      targets: Object.fromEntries(periodColumnOrder.map(type => [type, item?.targets[type] ?? null])),
    },
  });
  const fieldId = useWatch({ control, name: 'fieldId' });
  const fieldGoals = goals.filter(goal => goal.fieldId === fieldId);
  const submit = handleSubmit(input => {
    if (item && !isDirty) return onCancel();
    const targetTypes = periodColumnOrder.filter(type => dirtyFields.targets?.[type]);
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
    <EditorForm
      title={item ? 'Sửa Action' : 'Thêm Action'}
      size="xl"
      onCancel={onCancel}
      saving={isSubmitting || del.deleting}
      error={errors.root?.message}
      onSubmit={submit}
      deleteControl={item && onDelete ? (
        <DeleteConfirmControl
          label="Action"
          confirming={del.confirming}
          deleting={del.deleting}
          onStart={() => del.setConfirming(true)}
          onCancel={() => del.setConfirming(false)}
          onConfirm={() => void del.remove(message => setError('root', { message }))}
        />
      ) : undefined}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Tên Action" error={errors.name?.message}>
          <input autoFocus className="form-input" aria-invalid={!!errors.name} required {...register('name')} />
        </FormField>
        <FormField label="BLOCK" error={errors.blockLabel?.message}>
          <input className="form-input" placeholder="VD: HEALTH, ENG, TECH_LEARN, LONG BREAK"
            {...register('blockLabel', { setValueAs: blankToNull })} />
        </FormField>
        <FormField label="Lĩnh vực (Field)" error={errors.fieldId?.message}>
          <FieldSelect fields={fields} required aria-invalid={!!errors.fieldId}
            {...register('fieldId', { onChange: () => setValue('goalId', null, { shouldDirty: true }) })} />
        </FormField>
        <FormField label="Mục tiêu (GOAL)" error={errors.goalId?.message}>
          <select className="form-input" {...register('goalId', { setValueAs: blankToNull })}>
            <option value="">Không gắn mục tiêu</option>
            {fieldGoals.map(goal => (
              <option key={goal.id} value={goal.id}>
                {goal.name.length > 72 ? `${goal.name.slice(0, 72)}…` : goal.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>
      <fieldset className="rounded-lg border border-slate-200 px-4 pb-3.5 pt-2">
        <legend className="px-1 text-sm font-semibold">Quantity / Quality (Estimate) — Chu kỳ 3 năm</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {periodColumnOrder.map(type => (
            <FormField key={type} label={`${periodColumnHeaders[type]} (${periodLabels[type]})`} error={errors.targets?.[type]?.message}>
              <input className="form-input" {...register(`targets.${type}`, { setValueAs: blankToNull })} />
            </FormField>
          ))}
        </div>
      </fieldset>
      <FormField label="NOTE (Ghi chú)" error={errors.note?.message}>
        <textarea rows={2} className="form-input" {...register('note', { setValueAs: blankToNull })} />
      </FormField>
    </EditorForm>
  );
}
