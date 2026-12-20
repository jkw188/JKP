'use client';

import type { ActionLogProjects, ActionLogRegistration } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { savePlan } from '@/lib/action-management';
import { api, apiMessage } from '@/lib/api';
import { QuarterProjectSelect } from '../action-logs/quarter-project-select';

export function RegisterActionLogDialog({ action, onClose }: {
  action: { id: string; name: string };
  onClose: () => void;
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<ActionLogProjects>();
  const [projectId, setProjectId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const abort = new AbortController();
    api<ActionLogProjects>('/action-logs/projects', { signal: abort.signal }).then(result => {
      setProjects(result);
      setProjectId(result.currentProjectId ?? '');
    }).catch(error => {
      if (!abort.signal.aborted) setError(apiMessage(error));
    });
    return () => abort.abort();
  }, []);

  async function register() {
    if (!projectId || saving) return;
    setSaving(true);
    setError('');
    try {
      await savePlan<ActionLogRegistration>(`/action-logs/registrations/${action.id}`, 'PUT', { quarterProjectId: projectId });
      onClose();
      router.push(`/action-logs?actionId=${action.id}`);
      router.refresh();
    } catch (error) {
      setError(apiMessage(error));
      setSaving(false);
    }
  }

  return (
    <WorkspaceDialog title="Liên kết với Action Log" onClose={onClose} size="md">
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void register(); }}>
        <p className="font-semibold text-slate-900 wrap-anywhere">{action.name}</p>
        <p className="text-xs text-slate-600">
          Action sẽ mặc định được liên kết vào Action Log của tất cả 12 quý trong kế hoạch 3 năm chứa quý đã chọn.
        </p>
        {projects?.items.length ? (
          <QuarterProjectSelect projects={projects} value={projectId} onChange={setProjectId} disabled={saving} />
        ) : projects ? (
          <p className="text-sm text-slate-700">Tạo kế hoạch 3 năm hoặc dự án quý để liên kết với Action Log.</p>
        ) : !error && <p role="status" className="text-sm text-slate-600">Đang tải dự án quý…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={!projectId || saving}>{saving ? 'Đang liên kết…' : 'Liên kết'}</Button>
          {projects && !projects.items.length && <ButtonLink href="/quarter-projects" variant="outline">Dự án quý</ButtonLink>}
        </div>
      </form>
    </WorkspaceDialog>
  );
}
