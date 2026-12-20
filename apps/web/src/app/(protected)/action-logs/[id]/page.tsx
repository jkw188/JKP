import { calendarDateFormatter, type ActionLogDto, type ActionLogProjects } from '@jkp/contracts';
import type { Metadata } from 'next';
import { getEffectivePreferences } from '@/lib/session';
import { logGet, requireLogAccess } from '../action-log-data';
import { ActionLogNotice } from '../action-log-notice';
import { ActionLogDetail } from './action-log-detail';

export const metadata: Metadata = { title: 'Chi tiết Action Log' };

export default async function ActionLogDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { state, canWrite } = await requireLogAccess();
  if (state === 'DISABLED') return <ActionLogNotice disabled />;
  const { id } = await params;
  const [log, { timeZone }, projects] = await Promise.all([
    logGet<ActionLogDto>(`/action-logs/${encodeURIComponent(id)}`), getEffectivePreferences(),
    logGet<ActionLogProjects>('/action-logs/projects'),
  ]);
  return <ActionLogDetail key={log.id} initialLog={log} canWrite={canWrite} locked={state === 'LOCKED'}
    timeZone={timeZone} today={calendarDateFormatter(timeZone)(new Date())} projects={projects} />;
}
