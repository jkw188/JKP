'use client';

import type { ProductDto, ProjectDto, ProjectPage, QuarterProjectDto } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ApiError, api, apiMessage } from '@/lib/api';

async function fetchAllProjects(signal: AbortSignal): Promise<ProjectDto[]> {
  const all: ProjectDto[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 10; page++) {
    const path: string = cursor ? `/projects?cursor=${encodeURIComponent(cursor)}` : '/projects';
    const result: ProjectPage = await api<ProjectPage>(path, { signal });
    all.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return all;
}

export function ProjectQuarterLinkDialog({
  title,
  fixedProject,
  fixedQuarterProjectId,
  initialField = '',
  fieldOptions: providedFields,
  existingLinkedProjectIds = [],
  onLinked,
  onClose,
}: {
  title: string;
  fixedProject?: ProjectDto;
  fixedQuarterProjectId?: string;
  initialField?: string;
  fieldOptions?: string[];
  existingLinkedProjectIds?: string[];
  onLinked: (message: string) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const fieldListId = useId();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [projects, setProjects] = useState<ProjectDto[]>(fixedProject ? [fixedProject] : []);
  const [quarterProjects, setQuarterProjects] = useState<QuarterProjectDto[]>([]);
  const [fields, setFields] = useState<string[]>(providedFields ?? []);

  const [selectedProjectId, setSelectedProjectId] = useState(fixedProject?.id ?? '');
  const [selectedQuarterProjectId, setSelectedQuarterProjectId] = useState(fixedQuarterProjectId ?? '');
  const [field, setField] = useState(initialField);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');

    const tasks: Promise<void>[] = [];

    if (!fixedProject) {
      tasks.push(
        fetchAllProjects(controller.signal).then(items => {
          const excluded = new Set(existingLinkedProjectIds);
          const available = items.filter(item => !excluded.has(item.id));
          setProjects(available);
          setSelectedProjectId(prev => (prev && available.some(p => p.id === prev) ? prev : available[0]?.id ?? ''));
        }),
      );
    }

    if (!fixedQuarterProjectId) {
      tasks.push(
        api<{ items: QuarterProjectDto[] }>('/quarter-projects', { signal: controller.signal }).then(({ items }) => {
          const linked = items.filter(item => item.status === 'LINKED');
          setQuarterProjects(linked);
          setSelectedQuarterProjectId(prev =>
            prev && linked.some(qp => qp.id === prev) ? prev : linked[0]?.id ?? '',
          );
        }),
      );
    }

    if (!providedFields) {
      tasks.push(
        api<{ items: { id: string; name: string }[] }>('/quarter-projects/fields', { signal: controller.signal }).then(
          ({ items }) => {
            const names = items.map(item => item.name);
            setFields(names);
            setField(prev => prev || names[0] || '');
          },
        ),
      );
    }

    Promise.all(tasks)
      .then(() => {
        if (!controller.signal.aborted) setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return router.replace('/login');
        if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
        setLoadError(apiMessage(err));
        setLoading(false);
      });

    return () => controller.abort();
  }, [fixedProject, fixedQuarterProjectId, providedFields, router]);

  const selectedProject = fixedProject ?? projects.find(p => p.id === selectedProjectId) ?? null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const targetQuarterProjectId = fixedQuarterProjectId ?? selectedQuarterProjectId;
    const targetProjectId = fixedProject?.id ?? selectedProjectId;
    const trimmedField = field.trim();

    if (!targetProjectId) {
      setError('Chọn dự án muốn liên kết.');
      return;
    }
    if (!targetQuarterProjectId) {
      setError('Chọn dự án quý muốn liên kết.');
      return;
    }
    if (!trimmedField) {
      setError('Chọn hoặc nhập lĩnh vực tạo sản phẩm.');
      return;
    }

    setSubmitting(true);
    try {
      await api<ProductDto>(`/quarter-projects/${targetQuarterProjectId}/products/link-project`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ field: trimmedField, linkedProjectId: targetProjectId }),
      });
      onLinked(`Đã liên kết dự án “${selectedProject?.name ?? ''}” vào sản phẩm đầu ra.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <WorkspaceDialog title={title} size="md" onClose={() => !submitting && onClose()}>
      {loading ? (
        <p className="text-sm text-slate-600">Đang tải danh sách…</p>
      ) : loadError ? (
        <div className="space-y-4">
          <p role="alert" className="text-sm text-red-700">{loadError}</p>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={onClose}>Đóng</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={e => void handleSubmit(e)} noValidate className="space-y-4">
          <fieldset disabled={submitting} className="space-y-4">
            {!fixedProject && (
              <div>
                <label htmlFor="link-project-select" className="mb-1.5 block text-sm font-semibold">
                  Dự án muốn liên kết
                </label>
                {projects.length === 0 ? (
                  <p className="text-sm text-slate-600">Không còn dự án nào khả dụng để liên kết.</p>
                ) : (
                  <select
                    id="link-project-select"
                    className="form-input"
                    value={selectedProjectId}
                    onChange={e => setSelectedProjectId(e.target.value)}
                    required
                  >
                    {projects.map(project => (
                      <option key={project.id} value={project.id}>{project.name}</option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {!fixedQuarterProjectId && (
              <div>
                <label htmlFor="link-quarter-project-select" className="mb-1.5 block text-sm font-semibold">
                  Dự án quý
                </label>
                {quarterProjects.length === 0 ? (
                  <p className="text-sm text-slate-600">Chưa có dự án quý nào đã liên kết kỳ quý.</p>
                ) : (
                  <select
                    id="link-quarter-project-select"
                    className="form-input"
                    value={selectedQuarterProjectId}
                    onChange={e => setSelectedQuarterProjectId(e.target.value)}
                    required
                  >
                    {quarterProjects.map(qp => (
                      <option key={qp.id} value={qp.id}>
                        {qp.quarterLabel}{qp.code ? ` · ${qp.code}` : ''}{qp.name ? ` — ${qp.name}` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div>
              <label htmlFor="link-product-field" className="mb-1.5 block text-sm font-semibold">
                Lĩnh vực tạo sản phẩm
              </label>
              {fields.length > 0 ? (
                <>
                  <input
                    id="link-product-field"
                    list={fieldListId}
                    className="form-input"
                    placeholder="Chọn hoặc nhập lĩnh vực…"
                    value={field}
                    onChange={e => setField(e.target.value)}
                    required
                  />
                  <datalist id={fieldListId}>
                    {fields.map(option => <option key={option} value={option} />)}
                  </datalist>
                </>
              ) : (
                <input
                  id="link-product-field"
                  className="form-input"
                  placeholder="Nhập lĩnh vực…"
                  value={field}
                  onChange={e => setField(e.target.value)}
                  required
                />
              )}
            </div>

            {selectedProject && (
              <div className="rounded-lg border border-teal-200 bg-teal-50/60 px-3 py-2 text-xs text-teal-950">
                Cột <strong>Sản phẩm</strong> trong dự án quý sẽ tự động lấy tên dự án:{' '}
                <strong>{selectedProject.name}</strong>.
              </div>
            )}
          </fieldset>

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          <div className="workspace-form-actions">
            <Button
              type="submit"
              disabled={
                submitting ||
                (!fixedProject && projects.length === 0) ||
                (!fixedQuarterProjectId && quarterProjects.length === 0)
              }
            >
              {submitting ? 'Đang liên kết…' : 'Liên kết'}
            </Button>
            <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
              Hủy
            </Button>
          </div>
        </form>
      )}
    </WorkspaceDialog>
  );
}
