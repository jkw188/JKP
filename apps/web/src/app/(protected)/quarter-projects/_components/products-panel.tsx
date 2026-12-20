'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import type { ProductDto } from '@jkp/contracts';
import { FolderKanban, Link2, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ApiError, api, apiMessage } from '@/lib/api';
import { ProjectQuarterLinkDialog } from '../../projects/_components/project-quarter-link-dialog';
import { ProductForm } from './product-form';

type EditorState =
  | { kind: 'new'; initialField: string }
  | { kind: 'edit'; product: ProductDto }
  | null;

export function ProductsPanel({
  projectId,
  products,
  allFields = [],
  canWrite,
  canLinkProjects = false,
}: {
  projectId: string;
  products: ProductDto[];
  allFields?: string[];
  canWrite: boolean;
  canLinkProjects?: boolean;
}) {
  const router = useRouter();
  const [field, setField] = useState('');
  const [editor, setEditor] = useState<EditorState>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [refreshing, startTransition] = useTransition();

  const fields = [...new Set([...allFields, ...products.map(product => product.field)])];
  if (field && !fields.includes(field)) fields.push(field);
  const visibleFields = field ? fields.filter(name => name === field) : fields;
  const rows = visibleFields.flatMap(fieldName => {
    const matches = products.filter(product => product.field === fieldName);
    return (matches.length ? matches : [null]).map(product => ({ fieldName, product }));
  });
  const page = useTablePage(rows, { resetKey: field, pending: !!editor || refreshing, label: "dòng" });
  const linkedProjectIds = products
    .map(product => product.linkedProjectId)
    .filter((id): id is string => Boolean(id));

  function onSaved(message: string) {
    setEditor(null);
    setLinkDialogOpen(false);
    setErrorMessage('');
    setSavedMessage(message);
    startTransition(() => router.refresh());
  }

  async function unlinkProduct(product: ProductDto) {
    if (unlinkingId) return;
    if (!window.confirm(`Gỡ liên kết dự án “${product.name}” khỏi danh sách sản phẩm?`)) return;
    setUnlinkingId(product.id);
    setErrorMessage('');
    setSavedMessage('');
    try {
      await api(`/quarter-projects/${projectId}/products/${product.id}`, { method: 'DELETE' });
      setSavedMessage(`Đã gỡ liên kết dự án “${product.name}”.`);
      startTransition(() => router.refresh());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setErrorMessage(apiMessage(err));
    } finally {
      setUnlinkingId(null);
    }
  }

  return (
    <section className="workspace-page" aria-labelledby="products-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="products-heading" className="text-xl font-bold">Sản phẩm</h2>
        <div className="flex flex-wrap items-center gap-2">
          {canLinkProjects && (
            <Button
              type="button"
              variant="outline"
              disabled={!!editor || linkDialogOpen || refreshing}
              onClick={() => {
                setSavedMessage('');
                setErrorMessage('');
                setLinkDialogOpen(true);
              }}
            >
              <Link2 size={16} aria-hidden="true" /> Liên kết dự án quý
            </Button>
          )}
          {canWrite && (
            <Button
              type="button"
              disabled={!!editor || linkDialogOpen || refreshing}
              onClick={() => {
                setSavedMessage('');
                setErrorMessage('');
                setEditor({ kind: 'new', initialField: field });
              }}
            >
              Thêm sản phẩm
            </Button>
          )}
        </div>
      </div>

      {editor && (
        <WorkspaceDialog
          title={editor.kind === 'new' ? 'Thêm sản phẩm' : 'Sửa sản phẩm'}
          onClose={() => setEditor(null)}
        >
          <ProductForm
            key={editor.kind === 'new' ? `new:${editor.initialField}` : editor.product.id}
            projectId={projectId}
            product={editor.kind === 'edit' ? editor.product : undefined}
            initialField={editor.kind === 'new' ? editor.initialField : editor.product.field}
            fieldOptions={fields}
            onSaved={onSaved}
            onCancel={() => setEditor(null)}
          />
        </WorkspaceDialog>
      )}

      {linkDialogOpen && (
        <ProjectQuarterLinkDialog
          title="Liên kết dự án vào dự án quý"
          fixedQuarterProjectId={projectId}
          initialField={field || fields[0] || ''}
          fieldOptions={fields}
          existingLinkedProjectIds={linkedProjectIds}
          onLinked={onSaved}
          onClose={() => setLinkDialogOpen(false)}
        />
      )}

      {savedMessage && <p role="status" className="mt-4 text-sm text-teal-900">{savedMessage}</p>}
      {errorMessage && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage}</p>}

      {fields.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <label htmlFor="product-filter" className="text-sm font-semibold">Lọc theo lĩnh vực</label>
          <select
            id="product-filter"
            className="form-input w-auto max-w-full"
            value={field}
            onChange={event => setField(event.target.value)}
          >
            <option value="">Tất cả lĩnh vực ({fields.length})</option>
            {fields.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          {field && <Button type="button" variant="outline" onClick={() => setField('')}>Bỏ lọc</Button>}
        </div>
      )}

      <div
        aria-busy={refreshing}
        className="card paginated-table-card flex flex-col"
        role="region"
        aria-label="Danh sách sản phẩm"
        tabIndex={0}
      >
        {visibleFields.length === 0 ? (
          <p className="p-5 text-sm text-slate-700">
            Chưa có lĩnh vực nào. Hãy tạo lĩnh vực trong Action Plan hoặc thêm sản phẩm mới.
          </p>
        ) : (
          <div className="paged-table-scroll">
            <table className="d-table w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <tr>
                  <th scope="col" className="w-56 px-4 py-3">Lĩnh vực</th>
                  <th scope="col" className="px-4 py-3">Sản phẩm</th>
                  <th scope="col" className="px-4 py-3">Tiến độ</th>
                  {canWrite && <th scope="col" className="w-28 px-4 py-3"><span className="sr-only">Thao tác</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {page.rows.map(({ fieldName, product }, index) => {
                  if (!product) {
                    return (
                      <tr
                        key={`empty:${fieldName}`}
                        onDoubleClick={canWrite && !editor && !linkDialogOpen && !refreshing ? () => {
                          setSavedMessage('');
                          setEditor({ kind: 'new', initialField: fieldName });
                        } : undefined}
                        className={canWrite ? 'hover:bg-teal-50/40' : undefined}
                      >
                        <td className="px-4 py-3 align-top font-medium text-slate-900">{fieldName}</td>
                        <td className="px-4 py-3 align-top" />
                        <td className="px-4 py-3 align-top" />
                        {canWrite && (
                          <td className="px-4 py-3 align-top">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={!!editor || linkDialogOpen || refreshing}
                              aria-label={`Thêm sản phẩm cho lĩnh vực ${fieldName}`}
                              className="min-h-8 px-2.5 text-xs"
                              onClick={() => {
                                setSavedMessage('');
                                setEditor({ kind: 'new', initialField: fieldName });
                              }}
                            >
                              Thêm
                            </Button>
                          </td>
                        )}
                      </tr>
                    );
                  }

                  const isLinkedProject = Boolean(product.linkedProjectId);
                  const firstInGroup = page.rows[index - 1]?.fieldName !== fieldName;
                  const groupHeight = firstInGroup ? page.rows.filter(row => row.fieldName === fieldName).length : 0;
                  return (
                    <tr key={product.id}>
                      {firstInGroup && <td rowSpan={groupHeight} className="border-r border-slate-100 px-4 py-3 align-top font-medium text-slate-900">{fieldName}</td>}
                      <td className="px-4 py-3 align-top">
                        {isLinkedProject ? (
                          <Link
                            href={`/projects/${product.linkedProjectId}`}
                            className="inline-flex items-center gap-1.5 font-medium text-teal-900 underline underline-offset-4 hover:text-teal-700"
                          >
                            <FolderKanban size={15} className="shrink-0 text-teal-700" aria-hidden="true" />
                            <span>{product.name}</span>
                            <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 no-underline">
                              Dự án
                            </span>
                          </Link>
                        ) : (
                          <Link
                            href={`/quarter-projects/${projectId}/products/${product.id}`}
                            className="font-medium text-teal-900 underline underline-offset-4 hover:text-teal-700"
                          >
                            {product.name}
                          </Link>
                        )}
                      </td>
                      <td className="whitespace-pre-wrap px-4 py-3 align-top">{product.progress}</td>
                      {canWrite && (
                        <td className="px-4 py-3 align-top">
                          {isLinkedProject ? (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={!!editor || linkDialogOpen || refreshing || unlinkingId === product.id}
                              aria-label={`Gỡ liên kết dự án ${product.name}`}
                              className="min-h-8 px-2.5 text-xs"
                              onClick={() => void unlinkProduct(product)}
                            >
                              <Unlink size={13} aria-hidden="true" />
                              {unlinkingId === product.id ? 'Đang gỡ…' : 'Gỡ'}
                            </Button>
                          ) : !product.learningSubjectId && (
                            <Button
                              type="button"
                              variant="outline"
                              disabled={!!editor || linkDialogOpen || refreshing}
                              aria-label={`Sửa sản phẩm ${product.name}`}
                              className="min-h-8 px-2.5 text-xs"
                              onClick={() => {
                                setSavedMessage('');
                                setEditor({ kind: 'edit', product });
                              }}
                            >
                              Sửa
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {page.footer}
      </div>
    </section>
  );
}
