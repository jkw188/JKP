'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  financeFundCreateSchema, financePlanVndSchema, financeReconciliationInputSchema, financeTrackingSchema,
  type FinanceFund, type FinanceReconciliation, type FinanceTracking,
} from '@jkp/contracts';
import { useId, useState, type ReactNode } from 'react';
import { useForm, type FieldError, type FieldPath, type FieldValues, type UseFormSetError } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';

export type SaveFinance = (
  path: string, method: 'PUT' | 'PATCH' | 'POST' | 'DELETE', body: object | undefined, success: string,
  onError: (message: string, field?: string) => void,
) => Promise<void>;

const formClassName = 'space-y-4 rounded-xl border border-slate-200 bg-white p-4';
const fundFields = financeFundCreateSchema.extend({
  openingVnd: financeFundCreateSchema.shape.openingVnd.unwrap(),
  targetVnd: z.literal('').or(financePlanVndSchema),
});
const reconciliationFields = financeReconciliationInputSchema.options[0];
type FundFields = z.infer<typeof fundFields>;
type ReconciliationFields = z.infer<typeof reconciliationFields>;

function saveError<T extends FieldValues>(setError: UseFormSetError<T>, fields: readonly FieldPath<T>[]) {
  return (message: string, field?: string) => {
    const name = fields.find(item => item === field);
    if (name) setError(name, { message }, { shouldFocus: true });
    else setError('root', { message });
  };
}

function Field({ label, error, hideLabel, children }: {
  label: string; error?: FieldError; hideLabel?: boolean;
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5 text-sm">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'block font-semibold'}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error?.message && <p id={`${id}-error`} role="alert" className="text-red-700">{error.message}</p>}
    </div>
  );
}

function FormError({ message }: { message?: string }) {
  return message ? <p role="alert" className="text-sm text-red-700">{message}</p> : null;
}

export function TrackingForm({ tracking, save, onCancel }: { tracking: FinanceTracking | null; save: SaveFinance; onCancel: () => void }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<FinanceTracking>({
    resolver: zodResolver(financeTrackingSchema),
    defaultValues: tracking ?? { startDate: '', outsideOpeningVnd: '0' },
  });
  const submit = handleSubmit(values => save('/tracking', 'PUT', values, 'Đã lưu thiết lập theo dõi.', saveError(setError, ['startDate', 'outsideOpeningVnd'])));
  return (
    <form noValidate onSubmit={submit} className={formClassName}>
      <fieldset disabled={isSubmitting} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ngày bắt đầu theo dõi" error={errors.startDate}>
            {props => <input {...props} {...register('startDate')} type="date" required className="form-input" />}
          </Field>
          <Field label="Tiền ngoài quỹ đầu kỳ (VND)" error={errors.outsideOpeningVnd}>
            {props => <input {...props} {...register('outsideOpeningVnd')} required className="form-input" />}
          </Field>
        </div>
        <p className="text-sm text-slate-600">Nhập số dư ngay trước ngày bắt đầu theo dõi.</p>
        <FormError message={errors.root?.message} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit">{isSubmitting ? 'Đang lưu…' : 'Lưu thiết lập'}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </fieldset>
    </form>
  );
}

export function FundFormRow({ fund, save, onCancel }: { fund?: FinanceFund; save: SaveFinance; onCancel: () => void }) {
  const formId = useId();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting, isDirty, dirtyFields } } = useForm<FundFields>({
    resolver: zodResolver(fundFields), defaultValues: { label: fund?.label ?? '', openingVnd: fund?.openingVnd ?? '0', targetVnd: fund?.targetVnd ?? '' },
  });
  const submit = handleSubmit(values => save(fund ? `/funds/${fund.categoryId}` : '/funds', fund ? 'PATCH' : 'POST', {
    label: !fund || dirtyFields.label ? values.label : undefined,
    openingVnd: !fund || dirtyFields.openingVnd ? values.openingVnd : undefined,
    targetVnd: !fund || dirtyFields.targetVnd ? values.targetVnd || null : undefined,
  }, fund ? `Đã lưu quỹ ${values.label}.` : `Đã thêm quỹ ${values.label}.`, saveError(setError, ['label', 'openingVnd', 'targetVnd'])));

  return (
    <>
      <tr className="align-top bg-teal-50/50" onKeyDown={event => {
        if (event.key === 'Escape' && !isSubmitting) onCancel();
      }}>
        <td className="min-w-44 px-3 py-2">
          <Field label="Tên quỹ" hideLabel error={errors.label}>
            {props => <input {...props} {...register('label')} form={formId} required autoFocus placeholder="Tên quỹ"
              maxLength={80} disabled={isSubmitting} className="form-input" />}
          </Field>
        </td>
        <td className="min-w-36 px-3 py-2">
          <Field label="Số dư đầu kỳ (VND)" hideLabel error={errors.openingVnd}>
            {props => <input {...props} {...register('openingVnd')} form={formId} required disabled={isSubmitting} className="form-input text-right" />}
          </Field>
        </td>
        <td className="min-w-36 px-3 py-2">
          <Field label="Mục tiêu (VND)" hideLabel error={errors.targetVnd}>
            {props => <input {...props} {...register('targetVnd')} form={formId} inputMode="numeric"
              disabled={isSubmitting} className="form-input text-right" />}
          </Field>
        </td>
        <td colSpan={3} />
        <td className="px-3 py-2">
          <form id={formId} noValidate onSubmit={submit} className="flex justify-end gap-2">
            <Button type="submit" className="min-h-9 px-3" disabled={isSubmitting || (Boolean(fund) && !isDirty)}>
              {isSubmitting ? 'Đang lưu…' : 'Lưu'}
            </Button>
            <Button type="button" className="min-h-9 px-3" variant="outline" disabled={isSubmitting} onClick={onCancel}>Hủy</Button>
          </form>
        </td>
      </tr>
      {errors.root?.message && <tr><td colSpan={7} className="px-3 py-2"><FormError message={errors.root.message} /></td></tr>}
    </>
  );
}

export function ReconciliationForm({ month, snapshot, minDate, maxDate, save }: {
  month: string; snapshot: FinanceReconciliation | null; minDate: string; maxDate: string; save: SaveFinance;
}) {
  const [clearing, setClearing] = useState(false);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<ReconciliationFields>({
    resolver: zodResolver(reconciliationFields),
    defaultValues: { asOfDate: snapshot?.asOfDate ?? maxDate, actualOutsideVnd: snapshot?.actualOutsideVnd ?? '' },
  });
  const path = `/reconciliations/${month}`;
  const canMeasure = minDate <= maxDate;
  const onError = saveError(setError, ['asOfDate', 'actualOutsideVnd']);
  const submit = handleSubmit(values => {
    if (values.asOfDate < minDate || values.asOfDate > maxDate) {
      setError('asOfDate', { message: 'Chọn ngày đo trong tháng, từ ngày bắt đầu theo dõi đến hôm nay.' }, { shouldFocus: true });
      return;
    }
    return save(path, 'PUT', values, 'Đã lưu số dư thực tế.', onError);
  });

  async function clearSnapshot() {
    setClearing(true);
    try {
      await save(path, 'PUT', { actualOutsideVnd: null }, 'Đã xóa số dư thực tế của tháng.', onError);
    } finally {
      setClearing(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className={formClassName}>
      <fieldset disabled={isSubmitting || clearing} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Ngày đo" error={errors.asOfDate}>
            {props => <input {...props} {...register('asOfDate')} type="date" min={minDate} max={maxDate} required disabled={!canMeasure} className="form-input" />}
          </Field>
          <Field label="Tiền ngoài quỹ thực tế (VND)" error={errors.actualOutsideVnd}>
            {props => <input {...props} {...register('actualOutsideVnd')} required disabled={!canMeasure} className="form-input" />}
          </Field>
        </div>
        <p className="text-sm text-slate-600">{canMeasure ? 'Cộng số dư tiền mặt và tài khoản ngoài quỹ tại ngày đo.' : 'Tháng này chưa có ngày đo hợp lệ.'}</p>
        <FormError message={errors.root?.message} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!canMeasure}>{isSubmitting ? 'Đang lưu…' : 'Lưu số dư thực tế'}</Button>
          {snapshot && <Button type="button" variant="outline" onClick={() => void clearSnapshot()}>{clearing ? 'Đang xóa…' : 'Xóa số đã nhập'}</Button>}
        </div>
      </fieldset>
    </form>
  );
}
