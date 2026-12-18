'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { blockCreateSchema, type Block, type BlockCreate } from '@jkp/contracts';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, apiMessage } from '@/lib/api';
import { blockCatalogPath } from '@/lib/blocking';

export function BlockForm({ onCreated, onCancel }: { onCreated: (block: Block) => void; onCancel: () => void }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<BlockCreate>({
    resolver: zodResolver(blockCreateSchema),
    defaultValues: { code: '', name: '', description: '' },
  });

  async function create(input: BlockCreate) {
    try {
      const block = await api<Block>(blockCatalogPath, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      });
      onCreated(block);
    } catch (error) {
      setError('root', { message: apiMessage(error) });
    }
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit(create)}>
      <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {([
            ['code', 'Mã khối', 'Ví dụ FOCUS'],
            ['name', 'Tên khối', 'Ví dụ Làm việc tập trung'],
            ['description', 'Mô tả khối', 'Không bắt buộc'],
          ] as const).map(([name, label, placeholder]) => (
            <label key={name} className={`block space-y-1 text-sm font-medium ${name === 'description' ? 'sm:col-span-2' : ''}`}>
              <span>{label}</span>
              {name === 'description'
                ? <textarea className="form-input" rows={2} placeholder={placeholder} {...register(name)} />
                : <input className="form-input" autoFocus={name === 'code'} placeholder={placeholder}
                    maxLength={name === 'code' ? 64 : undefined} aria-invalid={Boolean(errors[name])} {...register(name)} />}
              {errors[name]?.message && <span role="alert" className="text-red-700">{errors[name]?.message}</span>}
            </label>
          ))}
        </div>
        {errors.root?.message && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
        <div className="workspace-form-actions justify-end">
          <Button type="button" variant="outline" onClick={onCancel}>Hủy</Button>
          <Button type="submit">{isSubmitting ? 'Đang tạo…' : 'Tạo khối'}</Button>
        </div>
      </fieldset>
    </form>
  );
}
