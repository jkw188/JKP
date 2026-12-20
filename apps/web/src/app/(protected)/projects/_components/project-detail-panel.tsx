'use client';

import {
  projectCreateSchema,
  projectStatusSchema,
  type ProjectDto,
  type ProjectQuarterLinkDto,
  type ProjectStatus,
} from '@jkp/contracts';
import { ExternalLink, Link2, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { ApiError, api, apiMessage } from '@/lib/api';
import { ProjectDate, StatusLabel, projectStatusLabels } from './project-display';
import { ProjectQuarterLinkDialog } from './project-quarter-link-dialog';

export function ProjectDetailPanel({
  initialProject,
  linkedQuarterProducts,
  canWrite,
  canLinkQuarterProjects,
}: {
  initialProject: ProjectDto;
  linkedQuarterProducts: ProjectQuarterLinkDto[];
  canWrite: boolean;
  canLinkQuarterProjects: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const [project, setProject] = useState(initialProject);
  useEffect(() => {
    setProject(initialProject);
  }, [initialProject]);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(project.name);
  const [status, setStatus] = useState<ProjectStatus>(project.status);
  const [startDate, setStartDate] = useState(project.startDate ?? '');
  const [targetDate, setTargetDate] = useState(project.targetDate ?? '');
  const [sourceUrl, setSourceUrl] = useState(project.sourceUrl ?? '');
  const [description, setDescription] = useState(project.description ?? '');
  const [saving, setSaving] = useState(false);
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function openInlineEdit() {
    if (!canWrite || saving || editing) return;
    setName(project.name);
    setStatus(project.status);
    setStartDate(project.startDate ?? '');
    setTargetDate(project.targetDate ?? '');
    setSourceUrl(project.sourceUrl ?? '');
    setDescription(project.description ?? '');
    setError('');
    setNotice('');
    setEditing(true);
  }

  async function saveInlineEdit() {
    if (saving) return;
    const payload = {
      name,
      status,
      startDate: startDate || null,
      targetDate: targetDate || null,
      sourceUrl: sourceUrl.trim() || null,
      description: description.trim() ? description : null,
    };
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
    if ((parsed.data.description ?? null) !== project.description) diff.description = parsed.data.description ?? null;

    if (Object.keys(diff).length === 0) {
      setEditing(false);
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
      setProject(updated);
      setEditing(false);
      setNotice('Đã lưu thay đổi dự án.');
      startRefresh(() => router.refresh());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function unlinkQuarterProduct(link: ProjectQuarterLinkDto) {
    if (unlinkingId) return;
    if (!window.confirm(`Gỡ liên kết dự án khỏi ${link.quarterLabel} (lĩnh vực ${link.field})?`)) return;
    setUnlinkingId(link.productId);
    setError('');
    setNotice('');
    try {
      await api(`/quarter-projects/${link.quarterProjectId}/products/${link.productId}`, { method: 'DELETE' });
      setNotice(`Đã gỡ liên kết khỏi ${link.quarterLabel}.`);
      startRefresh(() => router.refresh());
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setUnlinkingId(null);
    }
  }

  return (
    <section className="workspace-page">
      <section aria-labelledby="project-heading">
        <Link href="/projects" className="text-sm font-semibold text-teal-900 underline-offset-4 hover:underline">
          Về danh sách dự án
        </Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <h1 id="project-heading" className="min-w-0 text-3xl font-bold tracking-tight wrap-break-word">
            {project.name}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {canLinkQuarterProjects && (
              <Button
                type="button"
                variant="outline"
                disabled={saving || refreshing}
                onClick={() => {
                  setError('');
                  setNotice('');
                  setLinkDialogOpen(true);
                }}
              >
                <Link2 size={16} aria-hidden="true" /> Liên kết dự án quý
              </Button>
            )}
            {canWrite && !editing && (
              <Button type="button" variant="outline" disabled={saving || refreshing} onClick={openInlineEdit}>
                Sửa dự án
              </Button>
            )}
          </div>
        </div>
      </section>

      {notice && <p role="status" className="text-sm font-medium text-teal-800">{notice}</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      {linkDialogOpen && (
        <ProjectQuarterLinkDialog
          title="Liên kết dự án với dự án quý"
          fixedProject={project}
          onLinked={message => {
            setLinkDialogOpen(false);
            setNotice(message);
            startRefresh(() => router.refresh());
          }}
          onClose={() => setLinkDialogOpen(false)}
        />
      )}

      <div className="workspace-panel space-y-5">
        {editing ? (
          <form
            onSubmit={e => {
              e.preventDefault();
              void saveInlineEdit();
            }}
            onKeyDown={e => {
              if (e.key === 'Escape' && !saving) setEditing(false);
            }}
            className="space-y-4 rounded-xl border border-teal-200 bg-white p-5 text-sm"
          >
            <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="detail-name" className="mb-1.5 block font-semibold">Tên dự án</label>
                <input id="detail-name" className="form-input" required value={name} onChange={e => setName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="detail-status" className="mb-1.5 block font-semibold">Trạng thái</label>
                <select id="detail-status" className="form-input" value={status} onChange={e => setStatus(e.target.value as ProjectStatus)}>
                  {projectStatusSchema.options.map(value => (
                    <option key={value} value={value}>{projectStatusLabels[value]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="detail-source" className="mb-1.5 block font-semibold">Nguồn dự án (tùy chọn)</label>
                <input
                  id="detail-source"
                  type="url"
                  placeholder="https://..."
                  className="form-input"
                  value={sourceUrl}
                  onChange={e => setSourceUrl(e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="detail-start" className="mb-1.5 block font-semibold">Ngày bắt đầu</label>
                <input id="detail-start" type="date" className="form-input" value={startDate} onChange={e => setStartDate(e.target.value)} />
              </div>
              <div>
                <label htmlFor="detail-target" className="mb-1.5 block font-semibold">Ngày dự kiến kết thúc</label>
                <input id="detail-target" type="date" className="form-input" value={targetDate} onChange={e => setTargetDate(e.target.value)} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="detail-desc" className="mb-1.5 block font-semibold">Mô tả</label>
                <textarea id="detail-desc" rows={4} className="form-input" value={description} onChange={e => setDescription(e.target.value)} />
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thay đổi'}</Button>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>Hủy</Button>
            </div>
          </form>
        ) : (
          <dl
            onDoubleClick={canWrite ? openInlineEdit : undefined}
            title={canWrite ? 'Đúp chuột để sửa thông tin dự án' : undefined}
            className={`grid gap-5 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3 ${canWrite ? 'cursor-cell' : ''}`}
          >
            <div>
              <dt className="font-semibold">Trạng thái</dt>
              <dd className="mt-1"><StatusLabel status={project.status} /></dd>
            </div>
            <div>
              <dt className="font-semibold">Ngày bắt đầu</dt>
              <dd className="mt-1"><ProjectDate value={project.startDate} /></dd>
            </div>
            <div>
              <dt className="font-semibold">Ngày dự kiến kết thúc</dt>
              <dd className="mt-1"><ProjectDate value={project.targetDate} /></dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="font-semibold">Nguồn dự án</dt>
              <dd className="mt-1" onDoubleClick={e => e.stopPropagation()}>
                {project.sourceUrl ? (
                  <a
                    href={project.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-teal-800 underline underline-offset-4 hover:text-teal-700 break-all"
                  >
                    <ExternalLink size={15} className="shrink-0" aria-hidden="true" />
                    {project.sourceUrl}
                  </a>
                ) : (
                  <span className="text-slate-500">Chưa gắn nguồn dự án</span>
                )}
              </dd>
            </div>
            <div className="sm:col-span-3">
              <dt className="font-semibold">Mô tả</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-break-word">
                {project.description || <span className="text-slate-500">Chưa có mô tả</span>}
              </dd>
            </div>
          </dl>
        )}

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Dự án quý đã liên kết</h2>
            {canLinkQuarterProjects && (
              <ButtonLink href="/quarter-projects" variant="outline" className="min-h-8 px-2.5 text-xs">
                Mở danh sách dự án quý
              </ButtonLink>
            )}
          </div>
          {linkedQuarterProducts.length === 0 ? (
            <p className="text-sm text-slate-600">Dự án này chưa được liên kết với sản phẩm đầu ra nào trong dự án quý.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {linkedQuarterProducts.map(link => (
                <li key={link.productId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <Link
                      href={`/quarter-projects/${link.quarterProjectId}`}
                      className="font-semibold text-teal-900 underline underline-offset-4 hover:text-teal-700"
                    >
                      {link.quarterLabel}
                      {link.quarterProjectCode ? ` · ${link.quarterProjectCode}` : ''}
                      {link.quarterProjectName ? ` — ${link.quarterProjectName}` : ''}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-600">Lĩnh vực sản phẩm: {link.field}</p>
                  </div>
                  {canLinkQuarterProjects && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={unlinkingId === link.productId || refreshing}
                      className="min-h-8 px-2.5 text-xs"
                      onClick={() => void unlinkQuarterProduct(link)}
                    >
                      <Unlink size={13} aria-hidden="true" />
                      {unlinkingId === link.productId ? 'Đang gỡ…' : 'Gỡ liên kết'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
