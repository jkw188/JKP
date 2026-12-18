'use client';

import type { ProductDto } from '@jkp/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ProductForm } from './product-form';

export function ProductsPanel({ projectId, products, canWrite }: {
  projectId: string;
  products: ProductDto[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [field, setField] = useState('');
  const [editor, setEditor] = useState<ProductDto | 'new' | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const [refreshing, startTransition] = useTransition();
  const fields = [...new Set(products.map(product => product.field))];
  if (field && !fields.includes(field)) fields.push(field);
  const visibleProducts = field ? products.filter(product => product.field === field) : products;

  function onSaved(message: string) {
    setEditor(null);
    setSavedMessage(message);
    startTransition(() => router.refresh());
  }

  return (
    <section className="workspace-page" aria-labelledby="products-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="products-heading" className="text-xl font-bold">Sản phẩm</h2>
        {canWrite && (
          <Button type="button" disabled={!!editor || refreshing} onClick={() => {
            setSavedMessage('');
            setEditor('new');
          }}>Thêm sản phẩm</Button>
        )}
      </div>
      {editor && (
        <WorkspaceDialog title={editor === 'new' ? 'Thêm sản phẩm' : 'Sửa sản phẩm'} onClose={() => setEditor(null)}>
          <ProductForm key={editor === 'new' ? 'new' : editor.id} projectId={projectId}
            product={editor === 'new' ? undefined : editor} initialField={field}
            onSaved={onSaved} onCancel={() => setEditor(null)} />
        </WorkspaceDialog>
      )}
      {savedMessage && <p role="status" className="mt-4 text-sm text-teal-900">{savedMessage}</p>}
      {fields.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <label htmlFor="product-filter" className="text-sm font-semibold">Lọc theo lĩnh vực</label>
          <select id="product-filter" className="form-input w-auto max-w-full" value={field}
            onChange={event => setField(event.target.value)}>
            <option value="">Tất cả lĩnh vực</option>
            {fields.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          {field && <Button type="button" variant="outline" onClick={() => setField('')}>Bỏ lọc</Button>}
        </div>
      )}
      <div aria-busy={refreshing} className="workspace-panel rounded-xl border border-slate-200 bg-white"
        role="region" aria-label="Danh sách sản phẩm" tabIndex={0}>
        {visibleProducts.length === 0 ? (
          <p className="p-5 text-sm text-slate-700">
            {field ? 'Không có sản phẩm trong lĩnh vực đã chọn.' : 'Dự án chưa có sản phẩm.'}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Lĩnh vực</th>
                <th scope="col" className="px-4 py-3">Sản phẩm</th>
                <th scope="col" className="px-4 py-3">Tiến độ</th>
                {canWrite && <th scope="col" className="px-4 py-3"><span className="sr-only">Thao tác</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleProducts.map(product => (
                <tr key={product.id}>
                  <td className="px-4 py-3 align-top">{product.field}</td>
                  <td className="px-4 py-3 align-top">
                    <Link href={`/quarter-projects/${projectId}/products/${product.id}`}
                      className="font-medium text-teal-900 underline underline-offset-4 hover:text-teal-700">
                      {product.name}
                    </Link>
                  </td>
                  <td className="whitespace-pre-wrap px-4 py-3 align-top">{product.progress}</td>
                  {canWrite && (
                    <td className="px-4 py-3 align-top">
                      <Button type="button" variant="outline" disabled={!!editor || refreshing}
                        aria-label={`Sửa sản phẩm ${product.name}`} onClick={() => {
                          setSavedMessage('');
                          setEditor(product);
                        }}>Sửa</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
