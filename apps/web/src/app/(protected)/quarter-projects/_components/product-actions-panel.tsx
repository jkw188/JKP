'use client';

import type { ProductActionsDto } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { statusLabels } from '@/lib/action-management';
import { api, ApiError, apiMessage } from '@/lib/api';
import { ProductActionSelector } from './product-action-selector';

export function ProductActionsPanel({ actionsPath, canWrite }: { actionsPath: string; canWrite: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<ProductActionsDto | null>(null);
  const [readError, setReadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api<ProductActionsDto>(actionsPath, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setData(result);
        setReadError('');
      })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) router.replace('/login');
        else setReadError(apiMessage(error));
      });
    return () => controller.abort();
  }, [actionsPath, loadAttempt, router]);

  async function remove(actionId: string) {
    setRemovingId(actionId);
    setRemoveError('');
    setMessage('');
    try {
      await api<void>(`${actionsPath}/${actionId}`, { method: 'DELETE' });
      setData(current => current && { ...current, items: current.items.filter(item => item.actionId !== actionId) });
      setMessage('Đã gỡ liên kết.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setRemoveError(apiMessage(error));
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="product-actions-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="product-actions-heading" className="text-lg font-bold">Action liên kết</h2>
        {canWrite && data && !choosing && (
          <Button type="button" variant="outline" disabled={!!removingId} onClick={() => {
            setMessage('');
            setRemoveError('');
            setChoosing(true);
          }}>Chọn Action</Button>
        )}
      </div>
      {readError && (
        <div className="mt-3 space-y-3">
          <p role="alert" className="text-sm text-red-700">Không tải được Action liên kết. {readError}</p>
          <Button type="button" variant="outline" onClick={() => {
            setReadError('');
            setLoadAttempt(attempt => attempt + 1);
          }}>Tải lại Action liên kết</Button>
        </div>
      )}
      {!data && !readError && <p role="status" className="mt-3 text-sm text-slate-600">Đang tải Action liên kết…</p>}
      {canWrite && choosing && data && (
        <ProductActionSelector actionsPath={actionsPath} linkedIds={new Set(data.items.map(item => item.actionId))}
          onCancel={() => setChoosing(false)} onSaved={result => {
            setData(result);
            setChoosing(false);
            setMessage('Đã lưu liên kết.');
          }} />
      )}
      {message && <p role="status" className="mt-3 text-sm text-teal-900">{message}</p>}
      {removeError && <p role="alert" className="mt-3 text-sm text-red-700">{removeError}</p>}
      {data && (data.items.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">Sản phẩm chưa có Action liên kết.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th scope="col" className="px-3 py-2">Action</th>
                <th scope="col" className="px-3 py-2">Chỉ tiêu quý</th>
                <th scope="col" className="px-3 py-2">Trạng thái</th>
                {canWrite && <th scope="col" className="px-3 py-2"><span className="sr-only">Thao tác</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map(item => (
                <tr key={item.actionId}>
                  <td className="px-3 py-2 align-top">
                    <Link href={`/action-plan#action-${item.actionId}`}
                      className="font-medium text-teal-900 underline underline-offset-4 hover:text-teal-700">
                      {item.name}
                    </Link>
                  </td>
                  <td className="whitespace-pre-wrap px-3 py-2 align-top">{item.quarterlyTarget}</td>
                  <td className="px-3 py-2 align-top">{item.status === null ? null : statusLabels[item.status]}</td>
                  {canWrite && (
                    <td className="px-3 py-2 text-right align-top">
                      <Button type="button" variant="outline" disabled={choosing || !!removingId}
                        aria-label={`Gỡ liên kết với ${item.name}`} onClick={() => void remove(item.actionId)}>
                        {removingId === item.actionId ? 'Đang gỡ…' : 'Gỡ'}
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
