import { applicationDate, type ActionLogDto } from '@jkp/contracts';
import type { Metadata } from 'next';
import { logGet, requireLogAccess } from '../action-log-data';
import { ActionLogDetail } from './action-log-detail';

export const metadata: Metadata = { title: 'Chi tiết Action Log' };

export default async function ActionLogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { canWrite } = await requireLogAccess();
  const { id } = await params;
  const log = await logGet<ActionLogDto>(`/action-logs/${encodeURIComponent(id)}`);
  return <ActionLogDetail key={log.id} initialLog={log} canWrite={canWrite} today={applicationDate()} />;
}
