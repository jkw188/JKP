'use client';

import { actionLogCategoryLabels, formatCalendarDateVn, type ActionLogDto, type ActionLogProjects } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { ActionLogForm } from '../action-log-form';
import { ActionLogNotice } from '../action-log-notice';
import { ActionLogSource } from '../action-log-source';

export function ActionLogDetail({ initialLog, canWrite, locked, timeZone, today, projects }: {
  initialLog: ActionLogDto; canWrite: boolean; locked: boolean; timeZone: string; today: string; projects: ActionLogProjects;
}) {
  const router = useRouter();
  const [checkingAccess, checkAccess] = useTransition();
  const [savedLog, setSavedLog] = useState<ActionLogDto>();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const log = savedLog ?? initialLog;
  const project = projects.items.find(item => item.id === log.quarterProjectId);
  const listUrl = `/action-logs?actionId=${log.actionId}`;

  async function remove() {
    setDeleting(true);
    setError('');
    try {
      await api<void>(`/action-logs/${log.id}`, { method: 'DELETE' });
      router.replace(listUrl);
      router.refresh();
    } catch (error) {
      setDeleting(false);
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.code === 'FEATURE_DISABLED') return window.location.replace('/action-logs');
        if (error.code === 'FEATURE_LOCKED') {
          setConfirming(false);
          checkAccess(() => router.refresh());
        } else if (error.status === 403) {
          return router.replace('/access-denied');
        }
      }
      setError(apiMessage(error));
    }
  }

  if (editing) {
    return (
      <div className="space-y-6">
        {locked && <><ActionLogNotice /><Button type="button" variant="outline" onClick={() => setEditing(false)}>Về chi tiết</Button></>}
        <ActionLogForm log={log} timeZone={timeZone} today={today} canWrite={canWrite} projects={projects}
          onCancel={() => setEditing(false)} onSave={saved => {
          setSavedLog(saved);
          setEditing(false);
        }} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-semibold text-slate-600">{log.category === 'BOOK' ? 'Sách' : 'Tiêu đề'}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight wrap-anywhere">{log.title || 'Chi tiết Action Log'}</h1>
      </div>
      {locked && <ActionLogNotice />}
      {savedLog && <p role="status" className="text-sm text-teal-800">Đã lưu Action Log.</p>}
      <dl className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-2">
        {[
          { label: 'Action', value: log.actionName },
          { label: 'Ngày thực hiện', value: log.logDate },
          { label: 'Dự án quý', value: project && `${project.name ? `${project.name} · ` : ''}${project.quarterLabel} · ${formatCalendarDateVn(project.startDate)}` },
          { label: 'Nhóm', value: log.category ? actionLogCategoryLabels[log.category] : null },
          { label: 'Nguồn', value: log.source ? <ActionLogSource source={log.source} /> : null },
          { label: 'Nội dung', value: log.content, wide: true },
          { label: 'Ghi chú', value: log.note, wide: true },
        ].map(({ label, value, wide }) => (
          <div key={label} className={wide ? 'sm:col-span-2' : undefined}>
            <dt className="font-semibold">{label}</dt>
            <dd className="mt-1 whitespace-pre-wrap text-slate-700 wrap-anywhere">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <ButtonLink href={listUrl} variant="outline">Xem log của Action</ButtonLink>
        <ButtonLink href={`/plan-tracking?date=${log.logDate}`} variant="outline">Mở theo dõi ngày</ButtonLink>
        {canWrite && !confirming && !checkingAccess && (
          <>
            <Button type="button" onClick={() => setEditing(true)}>Sửa</Button>
            <Button type="button" variant="outline" className="text-red-700"
              onClick={() => setConfirming(true)}>Xóa</Button>
          </>
        )}
      </div>
      {!locked && !confirming && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {canWrite && confirming && (
        <section aria-labelledby="confirm-delete" className="space-y-3 rounded-xl border border-red-200 bg-white p-5">
          <h2 id="confirm-delete" className="font-semibold">Xóa Action Log này?</h2>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="bg-red-700 hover:bg-red-800" disabled={deleting} onClick={remove}>
              {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
            </Button>
            <Button type="button" variant="outline" disabled={deleting}
              onClick={() => { setConfirming(false); setError(''); }}>Hủy</Button>
          </div>
        </section>
      )}
    </div>
  );
}
