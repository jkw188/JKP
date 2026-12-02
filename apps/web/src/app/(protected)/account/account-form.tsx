'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { accountUpdateSchema, type Account, type AccountUpdate } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

export function AccountForm({ account, canWrite }: { account: Account; canWrite: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm<AccountUpdate>({
    resolver: zodResolver(accountUpdateSchema),
    defaultValues: { displayName: account.displayName },
  });

  const submit = handleSubmit(async input => {
    setSaved(false);
    try {
      const updated = await api<Account>('/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      reset({ displayName: updated.displayName });
      setSaved(true);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div>
        <label htmlFor="account-email" className="mb-2 block text-sm font-semibold">Email</label>
        <input id="account-email" className="form-input" value={account.email} readOnly />
      </div>
      <div>
        <label htmlFor="display-name" className="mb-2 block text-sm font-semibold">Tên hiển thị</label>
        <input id="display-name" className="form-input" readOnly={!canWrite} {...register('displayName')}
          aria-invalid={!!errors.displayName} aria-describedby={errors.displayName ? 'name-error' : undefined} />
        {errors.displayName && <p id="name-error" className="mt-1 text-sm text-red-700">{errors.displayName.message}</p>}
      </div>
      {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      {saved && <p role="status" className="text-sm text-teal-900">Đã lưu tên hiển thị.</p>}
      {canWrite && <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>}
    </form>
  );
}
