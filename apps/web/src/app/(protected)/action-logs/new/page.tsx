import { calendarDateFormatter } from '@jkp/contracts';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { getEffectivePreferences } from '@/lib/session';
import { getLogActions, requireLogAccess } from '../action-log-data';
import { ActionLogForm } from '../action-log-form';

export const metadata: Metadata = { title: 'Ghi Action Log' };

export default async function NewActionLogPage({ searchParams }: {
  searchParams: Promise<{ actionId?: string | string[] }>;
}) {
  const { canWrite } = await requireLogAccess();
  if (!canWrite) redirect('/access-denied');
  const { actionId } = await searchParams;
  const [actions, { timeZone }] = await Promise.all([getLogActions(), getEffectivePreferences()]);
  const selectedAction = actions.find(action => action.id === actionId);
  if (actionId !== undefined && !selectedAction) notFound();

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Ghi Action Log</h1>
      {actions.length
        ? <ActionLogForm actions={actions} selectedAction={selectedAction}
          timeZone={timeZone} today={calendarDateFormatter(timeZone)(new Date())} />
        : <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm text-slate-600">Cần có Action để ghi log.</p>
          <ButtonLink href="/action-plan" variant="outline">Mở Action Plan</ButtonLink>
        </div>}
    </div>
  );
}
