'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  financeBalanceVndSchema, financeBudgetInputSchema, financePlanVndSchema, financeReconciliationInputSchema, financeTrackingSchema,
  type FinanceBudgetInput, type FinanceFund, type FinanceOverview, type FinanceReconciliation, type FinanceTracking,
} from '@jkp/contracts';
import { useId, useState, type ReactNode } from 'react';
import { useForm, type FieldError, type FieldPath, type FieldValues, type UseFormSetError } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';

export type SaveFinance = (
  path: string, method: 'PUT' | 'PATCH', body: object, success: string, onError: (message: string, field?: string) => void,
) => Promise<void>;

const formClassName = 'space-y-4 rounded-xl border border-slate-200 bg-white p-4';
const fundFields = z.object({ openingVnd: financeBalanceVndSchema, targetVnd: z.literal('').or(financePlanVndSchema) });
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

function Field({ label, error, children }: {
  label: string; error?: FieldError; children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5 text-sm">
      <label htmlFor={id} className="block font-semibold">{label}</label>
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

export function FundForm({ fund, save, onCancel }: { fund: FinanceFund; save: SaveFinance; onCancel: () => void }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting, isDirty, dirtyFields } } = useForm<FundFields>({
    resolver: zodResolver(fundFields), defaultValues: { openingVnd: fund.openingVnd, targetVnd: fund.targetVnd ?? '' },
  });
  const submit = handleSubmit(values => save(`/funds/${fund.categoryId}`, 'PATCH', {
    openingVnd: dirtyFields.openingVnd ? values.openingVnd : undefined,
    targetVnd: dirtyFields.targetVnd ? values.targetVnd || null : undefined,
  }, `Đã lưu quỹ ${fund.label}.`, saveError(setError, ['openingVnd', 'targetVnd'])));
  return (
    <form noValidate onSubmit={submit} className="border-t border-slate-200 pt-3">
      <fieldset disabled={isSubmitting} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Số dư quỹ đầu kỳ (VND)" error={errors.openingVnd}>
            {props => <input {...props} {...register('openingVnd')} required className="form-input" />}
          </Field>
          <Field label="Mục tiêu quỹ (VND)" error={errors.targetVnd}>
            {props => <input {...props} {...register('targetVnd')} inputMode="numeric" className="form-input" />}
          </Field>
        </div>
        <FormError message={errors.root?.message} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!isDirty}>{isSubmitting ? 'Đang lưu…' : 'Lưu quỹ'}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </fieldset>
    </form>
  );
}

export function BudgetForm({ data, save }: { data: FinanceOverview; save: SaveFinance }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<FinanceBudgetInput>({
    resolver: zodResolver(financeBudgetInputSchema),
    defaultValues: {
      plannedIncomeVnd: data.budget?.plannedIncomeVnd ?? '0',
      allocations: data.budgetItems.map(item => ({ categoryId: item.categoryId, plannedVnd: item.plannedVnd ?? '0' })),
    },
  });
  const submit = handleSubmit(values => save(`/budgets/${data.month}`, 'PUT', values, 'Đã lưu ngân sách tháng.', (message, field) => {
    const index = /^allocations\.(\d+)\.(?:categoryId|plannedVnd)$/.exec(field ?? '')?.[1];
    if (index !== undefined && Number(index) < data.budgetItems.length) {
      setError(`allocations.${Number(index)}.plannedVnd`, { message }, { shouldFocus: true });
    } else {
      saveError(setError, ['plannedIncomeVnd'])(message, field);
    }
  }));
  return (
    <form noValidate onSubmit={submit} className={formClassName}>
      <h2 className="text-lg font-semibold">Kế hoạch tháng</h2>
      <fieldset disabled={isSubmitting} className="space-y-4">
        <div className="max-w-xs">
          <Field label="Lương kế hoạch (VND)" error={errors.plannedIncomeVnd}>
            {props => <input {...props} {...register('plannedIncomeVnd')} inputMode="numeric" required className="form-input" />}
          </Field>
        </div>
        {(['EXPENSE', 'FUND'] as const).map(group => (
          <fieldset key={group}>
            <legend className="mb-3 text-sm font-semibold text-slate-700">{group === 'EXPENSE' ? 'Hạn mức chi (VND)' : 'Mức góp dự kiến (VND)'}</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.budgetItems.map((item, index) => item.group === group && (
                <div key={item.categoryId}>
                  <input type="hidden" {...register(`allocations.${index}.categoryId`)} />
                  <Field label={item.label} error={errors.allocations?.[index]?.plannedVnd ?? errors.allocations?.[index]?.categoryId}>
                    {props => <input {...props} {...register(`allocations.${index}.plannedVnd`)} inputMode="numeric" required className="form-input" />}
                  </Field>
                </div>
              ))}
            </div>
          </fieldset>
        ))}
        <FormError message={errors.root?.message} />
        <Button type="submit">{isSubmitting ? 'Đang lưu…' : 'Lưu ngân sách'}</Button>
      </fieldset>
    </form>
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
