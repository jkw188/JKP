'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  calendarDateFormatter, financeTransactionFieldsSchema, financeTransactionTypeSchema,
  type FinanceCategory, type FinanceTransactionDto, type FinanceTransactionFields, type FinanceTransactionUpdate,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useForm, useWatch, type FieldError } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';
import { categoriesForType, transactionTypeLabels } from './transaction-options';

interface FormProps {
  today: string;
  timeZone: string;
  categories: FinanceCategory[];
  transaction?: FinanceTransactionDto;
  onSave: (transaction: FinanceTransactionDto) => void;
  onCancel: () => void;
  onReload: (month?: string) => void;
}

function Field({ id, label, error, children }: { id: string; label: string; error?: FieldError; children: ReactNode }) {
  return (
    <div className="space-y-1.5 text-sm">
      <label htmlFor={id} className="block font-semibold">{label}</label>
      {children}
      {error?.message && <p id={`${id}-error`} role="alert" className="text-red-700">{error.message}</p>}
    </div>
  );
}

export function TransactionForm({ today, timeZone, categories, transaction, onSave, onCancel, onReload }: FormProps) {
  const router = useRouter();
  const formId = useId();
  const request = useRef<{ id: string; month: string } | undefined>(undefined);
  const [recovery, setRecovery] = useState<'reload' | 'conflict'>();
  const {
    control, register, handleSubmit, setValue, getValues, setError, clearErrors,
    formState: { errors, isDirty, dirtyFields, isSubmitting },
  } = useForm<FinanceTransactionFields>({
    resolver: zodResolver(financeTransactionFieldsSchema),
    defaultValues: {
      transactionDate: transaction?.transactionDate ?? today,
      type: transaction?.type,
      categoryId: transaction?.categoryId ?? '',
      amountVnd: transaction?.amountVnd ?? '',
      description: transaction?.description ?? '',
      note: transaction?.note ?? '',
    },
  });
  const type = useWatch({ control, name: 'type' });
  const options = categoriesForType(categories, type);

  function fieldProps(name: keyof FinanceTransactionFields) {
    return {
      id: `${formId}-${name}`,
      'aria-invalid': !!errors[name],
      'aria-describedby': errors[name] ? `${formId}-${name}-error` : undefined,
    };
  }

  const submit = handleSubmit(async fields => {
    setRecovery(undefined);
    if (fields.transactionDate > calendarDateFormatter(timeZone)(new Date())) {
      setError('transactionDate', { message: 'Ngày giao dịch phải từ hôm nay trở về trước.' }, { shouldFocus: true });
      return;
    }
    if (!categoriesForType(categories, fields.type).some(category => category.id === fields.categoryId)) {
      setError('categoryId', { message: 'Chọn khoản mục phù hợp với loại giao dịch.' }, { shouldFocus: true });
      return;
    }
    try {
      let saved: FinanceTransactionDto;
      if (transaction) {
        const patch: FinanceTransactionUpdate = {
          transactionDate: dirtyFields.transactionDate ? fields.transactionDate : undefined,
          type: dirtyFields.type ? fields.type : undefined,
          categoryId: dirtyFields.categoryId ? fields.categoryId : undefined,
          amountVnd: dirtyFields.amountVnd ? fields.amountVnd : undefined,
          description: dirtyFields.description ? fields.description || null : undefined,
          note: dirtyFields.note ? fields.note || null : undefined,
        };
        saved = await api<FinanceTransactionDto>(`/finance/transactions/${transaction.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
        });
      } else {
        request.current ??= { id: crypto.randomUUID(), month: fields.transactionDate.slice(0, 7) };
        saved = await api<FinanceTransactionDto>('/finance/transactions', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...fields, clientRequestId: request.current.id }),
        });
      }
      onSave(saved);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        if (error.status === 400 && error.field && Object.hasOwn(financeTransactionFieldsSchema.shape, error.field)) {
          setError(error.field as keyof FinanceTransactionFields, { message: error.message }, { shouldFocus: true });
          return;
        }
        if (error.status === 404) setRecovery('reload');
        if (error.status === 409) setRecovery('conflict');
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form noValidate onSubmit={submit} className="rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="mb-4 text-lg font-semibold">{transaction ? 'Sửa giao dịch' : 'Thêm giao dịch'}</h2>
      <fieldset disabled={isSubmitting} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ngày giao dịch" error={errors.transactionDate} id={fieldProps('transactionDate').id}>
            <input type="date" required max={today} className="form-input"
              {...fieldProps('transactionDate')} {...register('transactionDate')} />
          </Field>
          <Field label="Loại giao dịch" error={errors.type} id={fieldProps('type').id}>
            <select className="form-input" required {...fieldProps('type')} {...register('type', {
              onChange: event => {
                const nextType = financeTransactionTypeSchema.safeParse(event.target.value);
                if (!nextType.success || !categoriesForType(categories, nextType.data).some(item => item.id === getValues('categoryId'))) {
                  setValue('categoryId', '', { shouldDirty: true });
                  clearErrors('categoryId');
                }
              },
            })}>
              <option value="">Chọn loại</option>
              {financeTransactionTypeSchema.options.map(value => <option key={value} value={value}>{transactionTypeLabels[value]}</option>)}
            </select>
          </Field>
          <Field label="Khoản mục" error={errors.categoryId} id={fieldProps('categoryId').id}>
            <select className="form-input" required disabled={!type} {...fieldProps('categoryId')} {...register('categoryId')}>
              <option value="">Chọn khoản mục</option>
              {options.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
          </Field>
          <Field label="Số tiền (VND)" error={errors.amountVnd} id={fieldProps('amountVnd').id}>
            <input inputMode="numeric" className="form-input" required {...fieldProps('amountVnd')} {...register('amountVnd')} />
          </Field>
        </div>
        {type === 'FUND_WITHDRAWAL' && (
          <p className="text-sm text-slate-600">Khi dùng tiền đã rút để mua hàng, ghi thêm giao dịch Chi theo khoản mua.</p>
        )}
        <Field label="Nội dung" error={errors.description} id={fieldProps('description').id}>
          <input className="form-input" maxLength={240} {...fieldProps('description')} {...register('description')} />
        </Field>
        <Field label="Ghi chú" error={errors.note} id={fieldProps('note').id}>
          <textarea className="form-input" rows={3} maxLength={2000} {...fieldProps('note')} {...register('note')} />
        </Field>
        {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={recovery === 'conflict' || (!!transaction && !isDirty)}>
            {isSubmitting ? 'Đang lưu…' : 'Lưu giao dịch'}
          </Button>
          {recovery && (
            <Button type="button" variant="outline" onClick={() => {
              onReload(recovery === 'conflict' ? request.current?.month : undefined);
              if (recovery === 'conflict') request.current = undefined;
              setRecovery(undefined);
              clearErrors('root');
            }}>Tải lại giao dịch</Button>
          )}
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
        </div>
      </fieldset>
    </form>
  );
}
