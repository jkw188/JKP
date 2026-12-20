'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { accountUpdateSchema, avatarContentTypes, avatarFileLimit, type Account, type AccountUpdate } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { AccountAvatar } from '@/components/account-avatar';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, apiMessage } from '@/lib/api';

export function AccountForm({ account, canWrite }: { account: Account; canWrite: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [uploadedVersion, setUploadedVersion] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<AccountUpdate>({
    resolver: zodResolver(accountUpdateSchema),
    defaultValues: { displayName: account.displayName },
  });

  const submit = handleSubmit(async input => {
    try {
      const updated = await api<Account>('/account', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      reset({ displayName: updated.displayName });
      toast.success('Đã lưu tên hiển thị.');
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      toast.error(apiMessage(error));
    }
  });

  async function uploadAvatar(file: File) {
    if (!avatarContentTypes.some(type => type === file.type) || file.size > avatarFileLimit || !file.size) {
      toast.error('Chọn ảnh JPEG, PNG hoặc WebP tối đa 2 MiB.');
      return;
    }
    setUploading(true);
    const body = new FormData();
    body.set('file', file);
    try {
      const { avatarVersion } = await api<{ avatarVersion: string }>('/account/avatar', { method: 'PUT', body });
      setUploadedVersion(avatarVersion);
      toast.success('Đã cập nhật ảnh đại diện.');
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      else toast.error(apiMessage(error));
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <AccountAvatar displayName={account.displayName} version={uploadedVersion ?? account.avatarVersion}
          className="size-16! text-2xl!" />
        {canWrite && (
          <div>
            <label htmlFor="account-avatar">Ảnh đại diện</label>
            <input id="account-avatar" type="file" accept={avatarContentTypes.join(',')} disabled={uploading}
              aria-describedby="avatar-help" className="max-w-full text-xs file:mr-2 file:cursor-pointer file:rounded file:border-0 file:px-2 file:py-1"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void uploadAvatar(file);
              }} />
            <p id="avatar-help" role="status" className="mt-1 text-xs text-[#abbcd8]">
              {uploading ? 'Đang tải ảnh lên…' : 'JPEG, PNG hoặc WebP · Tối đa 2 MiB'}
            </p>
          </div>
        )}
      </div>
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
      {canWrite && <Button type="submit" disabled={isSubmitting}>{isSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>}
    </form>
  );
}
