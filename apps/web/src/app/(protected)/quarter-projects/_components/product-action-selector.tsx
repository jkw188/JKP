'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { productActionsInputSchema, type ActionDto, type ProductActionsDto, type ProductActionsInput } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

type SearchResult = { items: ActionDto[] } | { error: string };

export function ProductActionSelector({
  actionsPath, linkedIds, onSaved, onCancel,
}: {
  actionsPath: string;
  linkedIds: ReadonlySet<string>;
  onSaved: (result: ProductActionsDto) => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<SearchResult | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const { control, handleSubmit, setValue, setError, formState: { errors, isSubmitting } } =
    useForm<ProductActionsInput>({
      resolver: zodResolver(productActionsInputSchema),
      defaultValues: { actionIds: [] },
    });
  const selectedIds = useWatch({ control, name: 'actionIds' });

  useEffect(() => {
    const controller = new AbortController();
    const params = query ? `?q=${encodeURIComponent(query)}` : '';
    const timeout = window.setTimeout(() => {
      api<{ items: ActionDto[] }>(`/action-plan/actions${params}`, { signal: controller.signal })
        .then(result => {
          if (!controller.signal.aborted) setSearch(result);
        })
        .catch(error => {
          if (controller.signal.aborted) return;
          if (error instanceof ApiError && error.status === 401) router.replace('/login');
          else setSearch({ error: apiMessage(error) });
        });
    }, query ? 250 : 0);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [query, router, searchAttempt]);

  const submit = handleSubmit(async input => {
    try {
      const result = await api<ProductActionsDto>(actionsPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      onSaved(result);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setError('root', { message: apiMessage(error) });
    }
  });

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <label htmlFor="action-search" className="block text-sm font-semibold">Tìm Action theo tên</label>
      <input id="action-search" type="search" className="form-input" value={query} disabled={isSubmitting}
        onChange={event => {
          setQuery(event.target.value);
          setSearch(null);
        }} />
      {!search && <p role="status" className="text-sm text-slate-600">Đang tải danh sách Action…</p>}
      {search && 'error' in search && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-red-700">{search.error}</p>
          <Button type="button" variant="outline" disabled={isSubmitting} onClick={() => {
            setSearch(null);
            setSearchAttempt(attempt => attempt + 1);
          }}>Tải lại kết quả</Button>
        </div>
      )}
      {search && 'items' in search && (search.items.length === 0 ? (
        <p className="text-sm text-slate-600">{query ? 'Không tìm thấy Action phù hợp.' : 'Action Plan chưa có Action.'}</p>
      ) : (
        <fieldset disabled={isSubmitting}>
          <legend className="sr-only">Chọn Action muốn liên kết</legend>
          <ul className="max-h-64 divide-y divide-slate-200 overflow-y-auto rounded-md border border-slate-200 bg-white">
            {search.items.map(action => {
              const linked = linkedIds.has(action.id);
              return (
                <li key={action.id}>
                  <label className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input type="checkbox" className="size-4 shrink-0 accent-teal-700"
                      checked={linked || selectedIds.includes(action.id)} disabled={linked}
                      onChange={event => setValue('actionIds', event.target.checked
                        ? [...selectedIds, action.id]
                        : selectedIds.filter(id => id !== action.id))} />
                    <span className="min-w-0 flex-1 wrap-anywhere">{action.name}</span>
                    {linked && <span className="text-xs text-slate-600">Đã liên kết</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
      <p aria-live="polite" className="text-sm text-slate-600">Đã chọn {selectedIds.length} Action.</p>
      {errors.root && <p role="alert" className="text-sm text-red-700">{errors.root.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={isSubmitting || selectedIds.length === 0}>
          {isSubmitting ? 'Đang lưu…' : 'Lưu liên kết'}
        </Button>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>Hủy</Button>
      </div>
    </form>
  );
}
