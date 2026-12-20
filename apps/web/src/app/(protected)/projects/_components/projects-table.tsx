'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { TableCard } from '@/components/ui/table-card';
import {
  projectCreateSchema,
  projectStatusSchema,
  type ProjectDto,
  type ProjectStatus,
} from '@jkp/contracts';
import { ExternalLink, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';
import { ProjectDate, StatusLabel, projectStatusLabels } from './project-display';
import { ProjectQuarterLinkDialog } from './project-quarter-link-dialog';

type FocusField = 'name' | 'status' | 'startDate' | 'targetDate' | 'sourceUrl';

type RowDraft = {
  name: string;
  status: ProjectStatus;
  startDate: string;
  targetDate: string;
  sourceUrl: string;
};

function emptyDraft(): RowDraft {
  return { name: '', status: 'PLANNED', startDate: '', targetDate: '', sourceUrl: '' };
}

function draftFromProject(project: ProjectDto): RowDraft {
  return {
    name: project.name,
    status: project.status,
    startDate: project.startDate ?? '',
    targetDate: project.targetDate ?? '',
    sourceUrl: project.sourceUrl ?? '',
  };
}

function formatSourceLabel(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return 'Mở nguồn';
  }
}

export function ProjectsTable({
  filters,
  items,
  canWrite,
  canLinkQuarterProjects,
  hasFilters,
  initialCreate = false,
}: {
  filters: React.ReactNode;
  items: ProjectDto[];
  canWrite: boolean;
  canLinkQuarterProjects: boolean;
  hasFilters: boolean;
  initialCreate?: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const [projects, setProjects] = useState<ProjectDto[]>(items);
  useEffect(() => {
    setProjects(items);
  }, [items]);

  const [creating, setCreating] = useState(initialCreate && canWrite);
  const [createDraft, setCreateDraft] = useState<RowDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<RowDraft>(emptyDraft);
  const [focusField, setFocusField] = useState<FocusField>('name');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [linkDialogProject, setLinkDialogProject] = useState<ProjectDto | 'any' | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const statusRef = useRef<HTMLSelectElement>(null);
  const startDateRef = useRef<HTMLInputElement>(null);
  const targetDateRef = useRef<HTMLInputElement>(null);
  const sourceUrlRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!creating && !editingId) return;
    const target =
      focusField === 'name'
        ? nameRef.current
        : focusField === 'status'
          ? statusRef.current
          : focusField === 'startDate'
            ? startDateRef.current
            : focusField === 'targetDate'
              ? targetDateRef.current
              : sourceUrlRef.current;
    target?.focus();
    if (target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'url')) {
      target.select();
    }
  }, [creating, editingId, focusField]);

  const busy = saving || refreshing;

  const page = useTablePage(projects, { label: 'dự án', pending: creating || !!editingId || saving });

  function startCreate() {
    if (!canWrite || busy) return;
    setError('');
    setStatusMessage('');
    setEditingId(null);
    setCreateDraft(emptyDraft());
    setFocusField('name');
    setCreating(true);
  }

  function startEdit(project: ProjectDto, field: FocusField) {
    if (!canWrite || busy) return;
    setError('');
    setStatusMessage('');
    setCreating(false);
    setEditDraft(draftFromProject(project));
    setFocusField(field);
    setEditingId(project.id);
  }

  function cancelInline() {
    if (saving) return;
    setCreating(false);
    setEditingId(null);
    setError('');
  }

  function toPayload(draft: RowDraft) {
    return {
      name: draft.name,
      status: draft.status,
      startDate: draft.startDate || null,
      targetDate: draft.targetDate || null,
      sourceUrl: draft.sourceUrl.trim() || null,
    };
  }

  async function saveCreate() {
    if (saving) return;
    const payload = toPayload(createDraft);
    const parsed = projectCreateSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Thông tin dự án không hợp lệ.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await api<ProjectDto>('/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      setProjects(prev => [created, ...prev]);
      setCreating(false);
      setCreateDraft(emptyDraft());
      setStatusMessage(`Đã tạo dự án “${created.name}”.`);
      startRefresh(() => router.refresh());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveEdit(project: ProjectDto) {
    if (saving) return;
    const payload = toPayload(editDraft);
    const parsed = projectCreateSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Thông tin dự án không hợp lệ.');
      return;
    }
    const diff: Record<string, unknown> = {};
    if (parsed.data.name !== project.name) diff.name = parsed.data.name;
    if (parsed.data.status !== project.status) diff.status = parsed.data.status;
    if ((parsed.data.startDate ?? null) !== project.startDate) diff.startDate = parsed.data.startDate ?? null;
    if ((parsed.data.targetDate ?? null) !== project.targetDate) diff.targetDate = parsed.data.targetDate ?? null;
    if ((parsed.data.sourceUrl ?? null) !== project.sourceUrl) diff.sourceUrl = parsed.data.sourceUrl ?? null;

    if (Object.keys(diff).length === 0) {
      setEditingId(null);
      return;
    }

    setSaving(true);
    setError('');
    try {
      const updated = await api<ProjectDto>(`/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(diff),
      });
      setProjects(prev => prev.map(item => (item.id === updated.id ? updated : item)));
      setEditingId(null);
      setStatusMessage(`Đã lưu dự án “${updated.name}”.`);
      startRefresh(() => router.refresh());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  }

  function handleInlineKeyDown(event: KeyboardEvent<HTMLTableRowElement>, onSave: () => void) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelInline();
    } else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      onSave();
    }
  }

  function renderInlineRow(
    key: string,
    draft: RowDraft,
    setDraft: (updater: (prev: RowDraft) => RowDraft) => void,
    onSave: () => void,
  ) {
    return (
      <tr
        key={key}
        className="bg-teal-50/50 align-middle"
        onKeyDown={event => handleInlineKeyDown(event, onSave)}
      >
        <td className="min-w-44 px-3 py-2">
          <input
            ref={nameRef}
            type="text"
            aria-label="Tên dự án"
            placeholder="Nhập tên dự án…"
            required
            disabled={saving}
            value={draft.name}
            onChange={e => setDraft(prev => ({ ...prev, name: e.target.value }))}
            className="form-input h-9 py-1.5"
          />
        </td>
        <td className="min-w-36 px-3 py-2">
          <select
            ref={statusRef}
            aria-label="Trạng thái"
            disabled={saving}
            value={draft.status}
            onChange={e => setDraft(prev => ({ ...prev, status: e.target.value as ProjectStatus }))}
            className="form-input h-9 py-1.5"
          >
            {projectStatusSchema.options.map(value => (
              <option key={value} value={value}>{projectStatusLabels[value]}</option>
            ))}
          </select>
        </td>
        <td className="min-w-36 px-3 py-2">
          <input
            ref={startDateRef}
            type="date"
            aria-label="Ngày bắt đầu"
            disabled={saving}
            value={draft.startDate}
            onChange={e => setDraft(prev => ({ ...prev, startDate: e.target.value }))}
            className="form-input h-9 py-1.5"
          />
        </td>
        <td className="min-w-36 px-3 py-2">
          <input
            ref={targetDateRef}
            type="date"
            aria-label="Ngày dự kiến kết thúc"
            disabled={saving}
            value={draft.targetDate}
            onChange={e => setDraft(prev => ({ ...prev, targetDate: e.target.value }))}
            className="form-input h-9 py-1.5"
          />
        </td>
        <td className="min-w-44 px-3 py-2">
          <input
            ref={sourceUrlRef}
            type="url"
            aria-label="Nguồn dự án"
            placeholder="https://..."
            disabled={saving}
            value={draft.sourceUrl}
            onChange={e => setDraft(prev => ({ ...prev, sourceUrl: e.target.value }))}
            className="form-input h-9 py-1.5"
          />
        </td>
        <td className="whitespace-nowrap px-3 py-2 text-right">
          <div className="flex justify-end gap-1.5">
            <Button type="button" className="min-h-8 px-2.5 text-xs" disabled={saving} onClick={onSave}>
              {saving ? 'Đang lưu…' : 'Lưu'}
            </Button>
            <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" disabled={saving} onClick={cancelInline}>
              Hủy
            </Button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <>
      <div className="toolbar-bar">
        {filters}
        <div className="filter-group flex-row-reverse">
          {canWrite && (
            <Button type="button" disabled={busy || creating || editingId !== null} onClick={startCreate}>
              <Plus size={16} aria-hidden="true" /> Tạo dự án
            </Button>
          )}
          {canLinkQuarterProjects && (
            <Button
              type="button"
              variant="outline"
              disabled={busy || creating || editingId !== null || projects.length === 0}
              onClick={() => {
                setError('');
                setStatusMessage('');
                setLinkDialogProject('any');
              }}
            >
              Liên kết dự án quý
            </Button>
          )}
        </div>
        {canWrite && (
          <p className="sr-only">
            Đúp chuột vào ô dữ liệu để chỉnh sửa trực tiếp (Enter lưu, Esc hủy).
          </p>
        )}
      </div>

      {statusMessage && <p role="status" className="text-sm font-medium text-teal-800">{statusMessage}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {linkDialogProject && (
        <ProjectQuarterLinkDialog
          title="Liên kết dự án với dự án quý"
          fixedProject={linkDialogProject === 'any' ? undefined : linkDialogProject}
          onLinked={message => {
            setLinkDialogProject(null);
            setStatusMessage(message);
            startRefresh(() => router.refresh());
          }}
          onClose={() => setLinkDialogProject(null)}
        />
      )}

      <TableCard count={projects.length} pagination={page.footer}>
        <div
          aria-busy={refreshing}
          className="table-wrap"
          role="region"
          aria-label="Danh sách dự án"
          tabIndex={0}
        >
          <table className="d-table w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Tên dự án</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                <th scope="col" className="px-4 py-3">Ngày bắt đầu</th>
                <th scope="col" className="px-4 py-3">Ngày dự kiến kết thúc</th>
                <th scope="col" className="px-4 py-3">Nguồn dự án</th>
                <th scope="col" className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {creating && renderInlineRow('create-row', createDraft, setCreateDraft, () => void saveCreate())}

              {projects.length === 0 && !creating && (
                <tr
                  onDoubleClick={canWrite && !hasFilters ? startCreate : undefined}
                  className={canWrite && !hasFilters ? 'cursor-pointer hover:bg-teal-50/40' : undefined}
                >
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-600 select-none">
                    {hasFilters ? 'Không tìm thấy dự án phù hợp.' : 'Chưa có dự án.'}
                    {canWrite && !hasFilters && (
                      <span className="mt-1 block text-xs text-slate-500">
                        Bấm “Tạo dự án” hoặc đúp chuột vào đây để thêm dự án mới.
                      </span>
                    )}
                  </td>
                </tr>
              )}

              {page.rows.map(project =>
                editingId === project.id ? (
                  renderInlineRow(project.id, editDraft, setEditDraft, () => void saveEdit(project))
                ) : (
                  <tr key={project.id} className="hover:bg-slate-50">
                    <td
                      onDoubleClick={canWrite ? () => startEdit(project, 'name') : undefined}
                      className={`min-w-40 px-4 py-3 break-words font-semibold text-slate-900 ${canWrite ? 'cursor-cell' : ''}`}
                      title={canWrite ? 'Đúp chuột để sửa tên dự án' : undefined}
                    >
                      {project.name}
                    </td>
                    <td
                      onDoubleClick={canWrite ? () => startEdit(project, 'status') : undefined}
                      className={`px-4 py-3 ${canWrite ? 'cursor-cell' : ''}`}
                      title={canWrite ? 'Đúp chuột để sửa trạng thái' : undefined}
                    >
                      <StatusLabel status={project.status} />
                    </td>
                    <td
                      onDoubleClick={canWrite ? () => startEdit(project, 'startDate') : undefined}
                      className={`px-4 py-3 ${canWrite ? 'cursor-cell' : ''}`}
                      title={canWrite ? 'Đúp chuột để sửa ngày bắt đầu' : undefined}
                    >
                      <ProjectDate value={project.startDate} />
                    </td>
                    <td
                      onDoubleClick={canWrite ? () => startEdit(project, 'targetDate') : undefined}
                      className={`px-4 py-3 ${canWrite ? 'cursor-cell' : ''}`}
                      title={canWrite ? 'Đúp chuột để sửa ngày dự kiến kết thúc' : undefined}
                    >
                      <ProjectDate value={project.targetDate} />
                    </td>
                    <td
                      onDoubleClick={canWrite ? () => startEdit(project, 'sourceUrl') : undefined}
                      className={`min-w-36 px-4 py-3 ${canWrite ? 'cursor-cell' : ''}`}
                      title={canWrite ? 'Đúp chuột để sửa nguồn dự án' : undefined}
                    >
                      {project.sourceUrl ? (
                        <a
                          href={project.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={project.sourceUrl}
                          onDoubleClick={event => event.stopPropagation()}
                          className="inline-flex items-center gap-1 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-700"
                        >
                          <ExternalLink size={14} aria-hidden="true" />
                          <span className="max-w-44 truncate">{formatSourceLabel(project.sourceUrl)}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td
                      className="whitespace-nowrap px-4 py-2 text-right"
                      onDoubleClick={event => event.stopPropagation()}
                    >
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/projects/${project.id}`}
                          className="row-action"
                        >
                          Chi tiết
                        </Link>
                        {canWrite && (
                          <button
                            type="button"
                            disabled={busy || creating || editingId !== null}
                            onClick={() => startEdit(project, 'name')}
                            className="row-action disabled:opacity-50"
                          >
                            Sửa
                          </button>
                        )}
                        {canLinkQuarterProjects && (
                          <button
                            type="button"
                            disabled={busy || creating || editingId !== null}
                            onClick={() => {
                              setError('');
                              setStatusMessage('');
                              setLinkDialogProject(project);
                            }}
                            className="row-action disabled:opacity-50"
                          >
                            Liên kết quý
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </TableCard>
    </>
  );
}
