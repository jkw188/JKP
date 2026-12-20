'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  calendarDateFormatter, financeTransactionFieldsSchema, financeTransactionTypeSchema,
  type FinanceCategory, type FinanceTransactionDto, type FinanceTransactionFields, type FinanceTransactionType,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';
import { categoriesForType, transactionTypeLabels } from './transaction-options';

interface TransactionCreateRowProps {
  today: string;
  timeZone: string;
  categories: FinanceCategory[];
  defaultType?: FinanceTransactionType;
  defaultCategoryId?: string;
  focusSignal: number;
  onSave: (transaction: FinanceTransactionDto) => void;
  onCancel: () => void;
  onReload: (month?: string) => void;
}

export function TransactionCreateRow({
  today, timeZone, categories, defaultType, defaultCategoryId, focusSignal, onSave, onCancel, onReload,
}: TransactionCreateRowProps) {
  const router = useRouter();
  const formId = useId();
  const rowRef = useRef<HTMLTableRowElement>(null);
  const request = useRef<{ id: string; month: string } | undefined>(undefined);
  const [recovery, setRecovery] = useState<'reload' | 'conflict'>();
  const [showNote, setShowNote] = useState(false);

  const {
    control, register, handleSubmit, setValue, getValues, setError, clearErrors, setFocus,
    formState: { errors, isSubmitting },
  } = useForm<FinanceTransactionFields>({
    resolver: zodResolver(financeTransactionFieldsSchema),
    defaultValues: {
      transactionDate: today,
      type: defaultType,
      categoryId: defaultCategoryId ?? '',
      amountVnd: '',
      description: '',
      note: '',
    },
  });

  const type = useWatch({ control, name: 'type' });
  const options = categoriesForType(categories, type);

  useEffect(() => {
    rowRef.current?.scrollIntoView({ block: 'nearest' });
    if (focusSignal > 0 && rowRef.current?.contains(document.activeElement)) return;
    if (!getValues('type')) {
      setFocus('type');
    } else if (!getValues('categoryId')) {
      setFocus('categoryId');
    } else {
      setFocus('amountVnd');
    }
  }, [focusSignal, getValues, setFocus]);

  useEffect(() => {
    if (showNote) setFocus('note');
  }, [showNote, setFocus]);

  function fieldProps(name: keyof FinanceTransactionFields, label: string) {
    return {
      id: `${formId}-${name}`,
      form: formId,
      disabled: isSubmitting,
      'aria-label': label,
      'aria-invalid': Boolean(errors[name]),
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
      request.current ??= { id: crypto.randomUUID(), month: fields.transactionDate.slice(0, 7) };
      const saved = await api<FinanceTransactionDto>('/finance/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, clientRequestId: request.current.id }),
      });
      onSave(saved);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        if (error.status === 400 && error.field && Object.hasOwn(financeTransactionFieldsSchema.shape, error.field)) {
          if (error.field === 'note') setShowNote(true);
          setError(error.field as keyof FinanceTransactionFields, { message: error.message }, { shouldFocus: true });
          return;
        }
        if (error.status === 404) setRecovery('reload');
        if (error.status === 409) setRecovery('conflict');
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  const noteVisible = showNote || Boolean(errors.note);
  const showMetaRow = type === 'FUND_WITHDRAWAL' || Boolean(errors.root?.message) || Boolean(recovery);

  return (
    <>
      <tr ref={rowRef} data-inline-create="true" className="align-top bg-teal-50/50" onKeyDown={event => {
        if (event.key === 'Escape' && !isSubmitting) {
          event.preventDefault();
          onCancel();
        }
      }}>
        <td className="min-w-38 px-3 py-2.5">
          <input type="date" required max={today} className="form-input px-2.5 py-2 tabular-nums"
            {...fieldProps('transactionDate', 'Ngày giao dịch')} {...register('transactionDate')} />
          {errors.transactionDate?.message && (
            <p id={`${formId}-transactionDate-error`} role="alert" className="mt-1 text-xs text-red-700">
              {errors.transactionDate.message}
            </p>
          )}
        </td>
        <td className="min-w-32 px-3 py-2.5">
          <select required className="form-input px-2.5 py-2"
            {...fieldProps('type', 'Loại giao dịch')}
            {...register('type', {
              onChange: event => {
                const nextType = financeTransactionTypeSchema.safeParse(event.target.value);
                if (!nextType.success || !categoriesForType(categories, nextType.data).some(item => item.id === getValues('categoryId'))) {
                  setValue('categoryId', '', { shouldDirty: true });
                  clearErrors('categoryId');
                }
              },
            })}>
            <option value="">Chọn loại</option>
            {financeTransactionTypeSchema.options.map(value => (
              <option key={value} value={value}>{transactionTypeLabels[value]}</option>
            ))}
          </select>
          {errors.type?.message && (
            <p id={`${formId}-type-error`} role="alert" className="mt-1 text-xs text-red-700">
              {errors.type.message}
            </p>
          )}
        </td>
        <td className="min-w-40 px-3 py-2.5">
          <select required className="form-input px-2.5 py-2"
            {...fieldProps('categoryId', 'Khoản mục')} disabled={isSubmitting || !type} {...register('categoryId')}>
            <option value="">Chọn khoản mục</option>
            {options.map(category => (
              <option key={category.id} value={category.id}>{category.label}</option>
            ))}
          </select>
          {errors.categoryId?.message && (
            <p id={`${formId}-categoryId-error`} role="alert" className="mt-1 text-xs text-red-700">
              {errors.categoryId.message}
            </p>
          )}
        </td>
        <td className="min-w-34 px-3 py-2.5">
          <input inputMode="numeric" required placeholder="Số tiền (VND)" className="form-input px-2.5 py-2 text-right tabular-nums"
            {...fieldProps('amountVnd', 'Số tiền (VND)')} {...register('amountVnd')} />
          {errors.amountVnd?.message && (
            <p id={`${formId}-amountVnd-error`} role="alert" className="mt-1 text-xs text-red-700">
              {errors.amountVnd.message}
            </p>
          )}
        </td>
        <td className="min-w-48 px-3 py-2.5">
          <input maxLength={240} placeholder="Nội dung" className="form-input px-2.5 py-2"
            {...fieldProps('description', 'Nội dung')} {...register('description')} />
          {errors.description?.message && (
            <p id={`${formId}-description-error`} role="alert" className="mt-1 text-xs text-red-700">
              {errors.description.message}
            </p>
          )}
          {noteVisible ? (
            <div className="mt-1.5">
              <textarea rows={2} maxLength={2000} placeholder="Ghi chú (tùy chọn)" className="form-input px-2.5 py-1.5 text-xs"
                onKeyDown={event => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                {...fieldProps('note', 'Ghi chú')} {...register('note')} />
              {errors.note?.message && (
                <p id={`${formId}-note-error`} role="alert" className="mt-1 text-xs text-red-700">
                  {errors.note.message}
                </p>
              )}
            </div>
          ) : (
            <button type="button" disabled={isSubmitting} onClick={() => setShowNote(true)}
              className="mt-1 text-xs font-medium text-teal-800 hover:underline disabled:opacity-50">
              + Ghi chú
            </button>
          )}
        </td>
        <td className="whitespace-nowrap px-3 py-2.5 text-right">
          <form id={formId} noValidate onSubmit={submit} className="flex justify-end gap-1.5">
            <Button type="submit" className="min-h-9 px-3" disabled={isSubmitting || recovery === 'conflict'}>
              {isSubmitting ? 'Đang lưu…' : 'Lưu'}
            </Button>
            <Button type="button" variant="outline" className="min-h-9 px-3" disabled={isSubmitting} onClick={onCancel}>
              Hủy
            </Button>
          </form>
        </td>
      </tr>
      {showMetaRow && (
        <tr data-inline-create="true" className="bg-teal-50/40">
          <td colSpan={6} className="space-y-1.5 px-4 py-2 text-xs">
            {type === 'FUND_WITHDRAWAL' && (
              <p className="text-slate-600">Khi dùng tiền đã rút để mua hàng, ghi thêm giao dịch Chi theo khoản mua.</p>
            )}
            {errors.root?.message && <p role="alert" className="text-red-700">{errors.root.message}</p>}
            {recovery && (
              <div>
                <Button type="button" variant="outline" className="min-h-8 px-2.5 py-1 text-xs" onClick={() => {
                  onReload(recovery === 'conflict' ? request.current?.month : undefined);
                  if (recovery === 'conflict') request.current = undefined;
                  setRecovery(undefined);
                  clearErrors('root');
                }}>
                  Tải lại giao dịch
                </Button>
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
