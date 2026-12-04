'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { quarterProductProgressSchema, type QuarterProductProgress, type QuarterProductProgressDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const progressFormSchema = z.object({
  progress: z.string().transform(value => value.trim() || null).pipe(quarterProductProgressSchema.shape.progress),
});

export function ProductProgressForm({ productPath, progress }: { productPath: string; progress: string | null }) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const { register, handleSubmit, reset, setError, formState: { errors, isDirty, isSubmitting } } =
    useForm<z.input<typeof progressFormSchema>, unknown, QuarterProductProgress>({
      resolver: zodResolver(progressFormSchema),
      defaultValues: { progress: progress ?? '' },
    });

  const submit = handleSubmit(async input => {
    setSaved(false);
    try {
      const result = await api<QuarterProductProgressDto>(`${productPath}/progress`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      reset({ progress: result.progress ?? '' });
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
    <form onSubmit={submit} className="mt-3 space-y-3">
      <label htmlFor="product-progress" className="sr-only">Tiến độ sản phẩm</label>
      <textarea id="product-progress" rows={3} className="form-input" defaultValue={progress ?? ''} disabled={isSubmitting}
        aria-describedby="product-progress-hint" {...register('progress')} />
      <p id="product-progress-hint" className="text-sm text-slate-600">Để trống để xóa tiến độ.</p>
      <Button type="submit" disabled={!isDirty || isSubmitting}>
        {isSubmitting ? 'Đang lưu…' : 'Lưu tiến độ'}
      </Button>
      {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      {saved && !isDirty && <p role="status" className="text-sm text-teal-900">Đã lưu tiến độ.</p>}
    </form>
  );
}
