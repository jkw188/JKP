'use client';

import type { ActionFieldDto, ActionPlanDto, ReflectionActionLinkDto } from '@jkp/contracts';
import { Unlink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { ApiError, api, apiMessage } from '@/lib/api';

const TARGET_PREVIEW = [
  ['Ngày (Daily)', 'Duy trì mỗi ngày'],
  ['Tuần (Weekly)', 'Duy trì 1 tuần'],
  ['Tháng (Monthly)', 'Duy trì 1 tháng'],
  ['Quý (Quarterly)', 'Duy trì 1 quý'],
  ['Năm (Yearly)', 'Duy trì 1 năm'],
  ['3 năm (Triennially)', 'Duy trì 3 năm'],
] as const;

export function ReflectionActionLinkDialog({
  currentLink,
  onLinked,
  onUnlinked,
  onClose,
}: {
  currentLink: ReflectionActionLinkDto | null;
  onLinked: (link: ReflectionActionLinkDto) => void;
  onUnlinked: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [fields, setFields] = useState<ActionFieldDto[]>([]);
  const [loading, setLoading] = useState(!currentLink);
  const [loadError, setLoadError] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (currentLink) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api<ActionPlanDto>('/action-plan', { signal: controller.signal })
      .then(plan => {
        if (controller.signal.aborted) return;
        setFields(plan.fields);
        setSelectedFieldId(plan.fields[0]?.id ?? '');
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) return router.replace('/login');
        if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
        setLoadError(apiMessage(err));
        setLoading(false);
      });
    return () => controller.abort();
  }, [currentLink, router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedFieldId || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const link = await api<ReflectionActionLinkDto>('/reflections/action-plan-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fieldId: selectedFieldId }),
      });
      onLinked(link);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnlink() {
    if (submitting) return;
    if (!window.confirm('Gỡ liên kết giữa Nhật ký và Action Plan? Action “Nhật ký” trong Action Plan sẽ vẫn được giữ lại.')) {
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api('/reflections/action-plan-link', { method: 'DELETE' });
      onUnlinked();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return router.replace('/login');
      if (err instanceof ApiError && err.status === 403) return router.replace('/access-denied');
      setError(apiMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <WorkspaceDialog title="Liên kết Action Plan" size="md" onClose={() => !submitting && onClose()}>
      {currentLink ? (
        <div className="space-y-4 text-sm">
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-4 text-teal-950">
            <p className="font-semibold">Nhật ký đang được liên kết với Action Plan</p>
            <dl className="mt-2 space-y-1 text-xs">
              <div className="flex gap-2">
                <dt className="font-medium text-teal-800">Lĩnh vực:</dt>
                <dd className="font-semibold">{currentLink.fieldName}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="font-medium text-teal-800">Action:</dt>
                <dd className="font-semibold">{currentLink.actionName}</dd>
              </div>
            </dl>
            <p className="mt-2.5 text-xs text-teal-900">
              Khi viết nhật ký trong ngày, trạng thái Daily tự động chuyển sang <strong>FINISHED</strong>.
              Đủ nhật ký cả tuần/tháng/quý/năm/3 năm sẽ tự động cập nhật trạng thái tương ứng.
            </p>
          </div>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href="/action-plan" className="font-semibold text-teal-800 underline underline-offset-4 hover:text-teal-700">
              Mở trang Action Plan
            </Link>
            <div className="flex gap-2">
              <Button type="button" variant="outline" disabled={submitting} onClick={() => void handleUnlink()}>
                <Unlink size={14} aria-hidden="true" /> {submitting ? 'Đang gỡ…' : 'Gỡ liên kết'}
              </Button>
              <Button type="button" variant="outline" disabled={submitting} onClick={onClose}>
                Đóng
              </Button>
            </div>
          </div>
        </div>
      ) : loading ? (
        <p className="text-sm text-slate-600">Đang tải danh sách lĩnh vực trong Action Plan…</p>
      ) : loadError ? (
        <div className="space-y-4">
          <p role="alert" className="text-sm text-red-700">{loadError}</p>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={onClose}>Đóng</Button>
          </div>
        </div>
      ) : fields.length === 0 ? (
        <div className="space-y-4 text-sm">
          <p className="text-slate-700">
            Action Plan chưa có lĩnh vực nào. Hãy tạo ít nhất một lĩnh vực trong Action Plan trước khi liên kết.
          </p>
          <div className="flex justify-end gap-2">
            <Link
              href="/action-plan"
              className="inline-flex min-h-10 items-center rounded-lg bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900"
            >
              Đi đến Action Plan
            </Link>
            <Button type="button" variant="outline" onClick={onClose}>Đóng</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={e => void handleSubmit(e)} noValidate className="space-y-4">
          <fieldset disabled={submitting} className="space-y-4">
            <div>
              <label htmlFor="reflection-action-field" className="mb-1.5 block text-sm font-semibold">
                Chọn lĩnh vực trong Action Plan
              </label>
              <select
                id="reflection-action-field"
                className="form-input"
                value={selectedFieldId}
                onChange={e => setSelectedFieldId(e.target.value)}
                required
              >
                {fields.map(field => (
                  <option key={field.id} value={field.id}>{field.name}</option>
                ))}
              </select>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">Action sẽ được tạo tự động: “Nhật ký”</p>
              <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                {TARGET_PREVIEW.map(([period, target]) => (
                  <li key={period}>
                    <span className="font-medium text-slate-600">{period}:</span> {target}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-slate-600">
                Viết nhật ký ngày nào sẽ tự động đánh dấu <strong>FINISHED</strong> ở Daily; đủ cả tuần sẽ tự đánh dấu Weekly, và tương tự với Monthly, Quarterly, Yearly, Triennially.
              </p>
            </div>
          </fieldset>

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          <div className="workspace-form-actions">
            <Button type="submit" disabled={submitting || !selectedFieldId}>
              {submitting ? 'Đang liên kết…' : 'Tạo liên kết'}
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
