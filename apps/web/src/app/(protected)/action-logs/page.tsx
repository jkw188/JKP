import {
  calendarDateFormatter,
  type ActionLogList,
  type ActionLogProjects,
  type EffectivePreferences,
} from '@jkp/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { getLogRegistrations, logGet, requireLogAccess } from './action-log-data';
import { ActionLogGrid } from './action-log-grid';
import { ActionLogNotice } from './action-log-notice';
import { ActionLogQuarterBar } from './action-log-quarter-bar';

export const metadata: Metadata = { title: 'Action Log' };

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ActionLogsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { state, canWrite } = await requireLogAccess();
  if (state === 'DISABLED') return <ActionLogNotice disabled />;

  const [registrations, projects, preferences, params] = await Promise.all([
    getLogRegistrations(),
    logGet<ActionLogProjects>('/action-logs/projects'),
    logGet<EffectivePreferences>('/me/preferences'),
    searchParams,
  ]);

  const today = calendarDateFormatter(preferences.timeZone)(new Date());
  const requestedProjectId = firstParam(params.projectId);
  const requestedFrom = firstParam(params.from);
  const requestedActionId = firstParam(params.actionId);

  const selectedProject = (requestedProjectId
    ? projects.items.find(item => item.id === requestedProjectId)
    : undefined)
    ?? (requestedFrom
      ? projects.items.find(item => item.startDate <= requestedFrom && item.endDate >= requestedFrom)
      : undefined)
    ?? (projects.currentProjectId
      ? projects.items.find(item => item.id === projects.currentProjectId)
      : undefined)
    ?? projects.items[0];

  if (!selectedProject) {
    return (
      <section className="workspace-page">
        {state === 'LOCKED' && <ActionLogNotice />}
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <p className="text-sm text-slate-700">Chưa có dự án quý hoặc kế hoạch 3 năm nào để xem Action Log.</p>
          <ButtonLink variant="outline" href="/action-plan">Mở Action Plan</ButtonLink>
        </div>
      </section>
    );
  }

  const quarterRegistrations = registrations.filter(tab => tab.quarterProjectIds.includes(selectedProject.id));
  const active = quarterRegistrations.find(tab => tab.actionId === requestedActionId) ?? quarterRegistrations[0];

  if (!active) {
    return (
      <section className="workspace-page">
        {state === 'LOCKED' && <ActionLogNotice />}
        <ActionLogQuarterBar projects={projects} selectedProjectId={selectedProject.id} />
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <p className="text-sm text-slate-700">
            Chưa có Action nào liên kết với Action Log trong <strong>{selectedProject.quarterLabel}</strong>.
          </p>
          {canWrite && (
            <>
              <p className="text-sm text-slate-700">
                Trong Action Plan, nhấp chuột phải vào Action và chọn “Liên kết với Action Log” (mặc định liên kết cho cả 12 quý trong kế hoạch 3 năm).
              </p>
              <ButtonLink variant="outline" href="/action-plan">Mở Action Plan</ButtonLink>
            </>
          )}
        </div>
      </section>
    );
  }

  const query = new URLSearchParams({
    actionId: active.actionId,
    from: selectedProject.startDate,
    to: selectedProject.endDate,
    all: 'true',
  });
  const result = await logGet<ActionLogList>(`/action-logs?${query}`);

  return (
    <section className="workspace-page">
      {state === 'LOCKED' && <ActionLogNotice />}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
        <nav aria-label="Tab Action Log" className="flex flex-wrap gap-1.5">
          {quarterRegistrations.map(tab => (
            <Link
              key={tab.actionId}
              href={`/action-logs?projectId=${selectedProject.id}&actionId=${tab.actionId}`}
              prefetch={false}
              aria-current={tab.actionId === active.actionId ? 'page' : undefined}
              className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-white aria-[current=page]:bg-teal-800 aria-[current=page]:text-white"
            >
              {tab.actionName}
            </Link>
          ))}
        </nav>
      </div>

      <ActionLogGrid
        key={`${selectedProject.id}:${active.actionId}`}
        registration={active}
        selectedProject={selectedProject}
        projects={projects}
        initialLogs={result.items}
        today={today}
        canWrite={canWrite}
      />
    </section>
  );
}
