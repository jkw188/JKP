'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { quarterProductCreateSchema, type ProductDto, type QuarterProductCreate } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

const productFields = ['field', 'name'] as const;

export function ProductForm({
  projectId, product, initialField, fieldOptions = [], onSaved, onCancel,
}: {
  projectId: string;
  product?: ProductDto;
  initialField: string;
  fieldOptions?: string[];
  onSaved: (message: string) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const { register, handleSubmit, setError, formState: { dirtyFields, errors, isDirty, isSubmitting } } =
    useForm<QuarterProductCreate>({
      resolver: zodResolver(quarterProductCreateSchema),
      defaultValues: { field: product?.field ?? initialField, name: product?.name ?? '' },
    });

  const submit = handleSubmit(async input => {
    if (product && !isDirty) return;
    const productsPath = `/quarter-projects/${projectId}/products`;
    const body = product
      ? Object.fromEntries(productFields.filter(field => dirtyFields[field]).map(field => [field, input[field]]))
      : input;
    try {
      await api<ProductDto>(product ? `${productsPath}/${product.id}` : productsPath, {
        method: product ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      onSaved(product ? 'Đã lưu sản phẩm.' : 'Đã thêm sản phẩm.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="product-field" className="mb-2 block text-sm font-semibold">Lĩnh vực</label>
          <input id="product-field" list="product-field-options" className="form-input" required {...register('field')}
            aria-invalid={!!errors.field} aria-describedby={errors.field ? 'product-field-error' : undefined} />
          {fieldOptions.length > 0 && (
            <datalist id="product-field-options">
              {fieldOptions.map(option => <option key={option} value={option} />)}
            </datalist>
          )}
          {errors.field && <p id="product-field-error" className="mt-1 text-sm text-red-700">{errors.field.message}</p>}
        </div>
        <div>
          <label htmlFor="product-name" className="mb-2 block text-sm font-semibold">Sản phẩm</label>
          <input id="product-name" className="form-input" required {...register('name')}
            aria-invalid={!!errors.name} aria-describedby={errors.name ? 'product-name-error' : undefined} />
          {errors.name && <p id="product-name-error" className="mt-1 text-sm text-red-700">{errors.name.message}</p>}
        </div>
      </fieldset>
      {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      <div className="workspace-form-actions">
        <Button type="submit" disabled={isSubmitting || (!!product && !isDirty)}>
          {isSubmitting ? 'Đang lưu…' : 'Lưu sản phẩm'}
        </Button>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>Hủy</Button>
      </div>
    </form>
  );
}
