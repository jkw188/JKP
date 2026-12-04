'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { technologyMappingCreateSchema, type TechnologyMappingCreate } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { KnowledgeField } from './knowledge-field';

const fields = [
  { name: 'field', label: 'Field', placeholder: 'Database' },
  { name: 'technology', label: 'Technology', placeholder: 'Prisma' },
  { name: 'prefix', label: 'Prefix', placeholder: 'DB' },
] as const;
const defaultValues = { field: '', technology: '', prefix: '' };

export function TechnologyMappingForm({ existingFields }: { existingFields: string[] }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [saved, setSaved] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } =
    useForm<TechnologyMappingCreate>({ resolver: zodResolver(technologyMappingCreateSchema), defaultValues });
  const busy = isSubmitting || refreshing;
  const submit = handleSubmit(async input => {
    setSaved(false);
    setSessionExpired(false);
    try {
      await api('/knowledge/technologies', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      });
      reset(defaultValues);
      setSaved(true);
      startRefresh(() => router.refresh());
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) setSessionExpired(true);
        const field = fields.find(({ name }) => name === error.field);
        if (error.status === 400 && field) {
          setError(field.name, { message: error.message }, { shouldFocus: true });
          return;
        }
      }
      setError('root', { message: apiMessage(error) });
    }
  });
  return (
    <form onSubmit={submit} noValidate className="rounded-xl border border-slate-200 bg-white p-5">
      <fieldset disabled={busy}>
        <legend className="mb-3 font-semibold">Thêm ánh xạ</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {fields.map(({ name, label, placeholder }) => (
            <KnowledgeField key={name} label={label} error={errors[name]?.message}>
              {attrs => <input {...attrs} {...register(name)} placeholder={placeholder} required
                list={name === 'field' ? 'knowledge-existing-fields' : undefined} />}
            </KnowledgeField>
          ))}
          <datalist id="knowledge-existing-fields">
            {existingFields.map(value => <option key={value} value={value} />)}
          </datalist>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button type="submit">{busy ? 'Đang lưu…' : 'Thêm ánh xạ'}</Button>
          {saved && <p role="status" className="text-sm font-semibold text-teal-800">Đã thêm ánh xạ.</p>}
          {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
          {sessionExpired && <Link href="/login" target="_blank" rel="noopener noreferrer" className="text-sm text-teal-800 underline">Đăng nhập lại trong tab mới</Link>}
        </div>
      </fieldset>
    </form>
  );
}
