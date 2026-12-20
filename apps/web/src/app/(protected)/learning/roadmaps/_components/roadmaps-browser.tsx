'use client';

import {
  formatCalendarDateVn,
  type RoadmapList,
  type RoadmapQuarterProjects,
} from '@jkp/contracts';
import { CalendarDays, ChevronLeft, ChevronRight, Link2, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, apiMessage } from '@/lib/api';
import { LearningDescription, LearningProgress } from './learning-display';
import { LearningEditor } from './learning-editor';

export function RoadmapsBrowser({
  roadmaps,
  quarterProjects,
  initialQuarterProjectId,
  canWrite,
}: {
  roadmaps: RoadmapList['items'];
  quarterProjects: RoadmapQuarterProjects;
  initialQuarterProjectId: string | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [refreshing, startRefresh] = useTransition();
  const projects = quarterProjects.items;

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    if (initialQuarterProjectId && projects.some(project => project.id === initialQuarterProjectId)) {
      return initialQuarterProjectId;
    }
    if (quarterProjects.currentProjectId && projects.some(project => project.id === quarterProjects.currentProjectId)) {
      return quarterProjects.currentProjectId;
    }
    return projects[0]?.id ?? null;
  });
  const [showAll, setShowAll] = useState(projects.length === 0);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [busyRoadmapId, setBusyRoadmapId] = useState<string | null>(null);

  const selectedIndex = useMemo(
    () => (selectedProjectId ? projects.findIndex(project => project.id === selectedProjectId) : -1),
    [projects, selectedProjectId],
  );
  const selectedProject = selectedIndex >= 0 ? projects[selectedIndex] : null;
  const prevProject = selectedIndex > 0 ? projects[selectedIndex - 1] : null;
  const nextProject = selectedIndex >= 0 && selectedIndex < projects.length - 1 ? projects[selectedIndex + 1] : null;
  const isCurrentQuarter = Boolean(selectedProject && selectedProject.id === quarterProjects.currentProjectId);

  const visibleRoadmaps = useMemo(() => {
    if (showAll || !selectedProject) return roadmaps;
    return roadmaps.filter(roadmap => roadmap.quarterProjectIds.includes(selectedProject.id));
  }, [roadmaps, showAll, selectedProject]);

  function selectQuarter(id: string) {
    setSelectedProjectId(id);
    setShowAll(false);
    router.replace(`/learning/roadmaps?quarterProjectId=${id}`, { scroll: false });
  }

  async function toggleQuarterLink(roadmapId: string, linked: boolean) {
    if (!selectedProject || busyRoadmapId) return;
    setBusyRoadmapId(roadmapId);
    try {
      await api(`/learning/roadmaps/${roadmapId}/quarter-projects/${selectedProject.id}`, {
        method: linked ? 'DELETE' : 'PUT',
      });
      toast.success(
        linked
          ? `Đã gỡ lộ trình khỏi ${selectedProject.quarterLabel}.`
          : `Đã gắn lộ trình vào ${selectedProject.quarterLabel}.`,
      );
      startRefresh(() => router.refresh());
    } catch (error) {
      toast.error(apiMessage(error));
    } finally {
      setBusyRoadmapId(null);
    }
  }

  return (
    <div className="workspace-page">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Lộ trình học tập</h1>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            {selectedProject && !showAll && roadmaps.length > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={refreshing}
                onClick={() => setLinkDialogOpen(true)}
              >
                <Link2 size={15} aria-hidden="true" />
                Gắn lộ trình vào quý này
              </Button>
            )}
            <LearningEditor
              kind="lộ trình"
              path="/learning/roadmaps"
              quarterProjects={projects}
              defaultQuarterProjectIds={selectedProject ? [selectedProject.id] : []}
            />
          </div>
        )}
      </header>

      {projects.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!prevProject}
              aria-label="Dự án quý trước"
              className="min-h-8 px-2.5 text-xs"
              onClick={() => prevProject && selectQuarter(prevProject.id)}
            >
              <ChevronLeft size={15} aria-hidden="true" />
              Quý trước
            </Button>

            {selectedProject && (
              <div className="flex flex-wrap items-center gap-2 px-1">
                <span className="text-sm font-semibold text-slate-900">
                  {selectedProject.quarterLabel}
                  {selectedProject.name ? ` · ${selectedProject.name}` : ''}
                </span>
                <span className="text-xs tabular-nums text-slate-500">
                  ({formatCalendarDateVn(selectedProject.startDate)} – {formatCalendarDateVn(selectedProject.endDate)})
                </span>
                {isCurrentQuarter && (
                  <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                    Quý hiện tại
                  </span>
                )}
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              disabled={!nextProject}
              aria-label="Dự án quý sau"
              className="min-h-8 px-2.5 text-xs"
              onClick={() => nextProject && selectQuarter(nextProject.id)}
            >
              Quý sau
              <ChevronRight size={15} aria-hidden="true" />
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {quarterProjects.currentProjectId && (!isCurrentQuarter || showAll) && (
              <Button
                type="button"
                variant="outline"
                className="min-h-8 px-2.5 text-xs"
                onClick={() => selectQuarter(quarterProjects.currentProjectId!)}
              >
                Quý hiện tại
              </Button>
            )}
            <Button
              type="button"
              variant={showAll ? 'primary' : 'outline'}
              className="min-h-8 px-2.5 text-xs"
              onClick={() => setShowAll(prev => !prev)}
            >
              {showAll ? `Tất cả lộ trình (${roadmaps.length})` : `Xem tất cả (${roadmaps.length})`}
            </Button>
          </div>
        </div>
      )}

      {visibleRoadmaps.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
          <p>
            {selectedProject && !showAll
              ? `Chưa có lộ trình học tập nào thuộc ${selectedProject.quarterLabel}${selectedProject.name ? ` (${selectedProject.name})` : ''}.`
              : 'Chưa có lộ trình học tập nào.'}
          </p>
          {canWrite && selectedProject && !showAll && roadmaps.length > 0 && (
            <Button type="button" variant="outline" onClick={() => setLinkDialogOpen(true)}>
              <Link2 size={15} aria-hidden="true" />
              Gắn lộ trình có sẵn vào {selectedProject.quarterLabel}
            </Button>
          )}
        </div>
      ) : (
        <div className="workspace-panel" aria-label="Danh sách lộ trình" role="region" tabIndex={0}>
          <ul className="grid gap-4 sm:grid-cols-2">
            {visibleRoadmaps.map(item => (
              <li key={item.id} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 wrap-break-word text-base font-semibold text-slate-900">{item.title}</h2>
                  {canWrite && selectedProject && !showAll && (
                    <button
                      type="button"
                      disabled={busyRoadmapId === item.id || refreshing}
                      title={`Gỡ khỏi ${selectedProject.quarterLabel}`}
                      aria-label={`Gỡ lộ trình ${item.title} khỏi ${selectedProject.quarterLabel}`}
                      onClick={() => void toggleQuarterLink(item.id, true)}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                    >
                      <Unlink size={12} aria-hidden="true" />
                      Gỡ
                    </button>
                  )}
                </div>

                {item.quarterProjects.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {item.quarterProjects.map(project => (
                      <Link
                        key={project.id}
                        href={`/quarter-projects/${project.id}`}
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          project.id === selectedProject?.id
                            ? 'border-teal-300 bg-teal-50 text-teal-900'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-200'
                        }`}
                      >
                        {project.quarterLabel}{project.name ? ` · ${project.name}` : ''}
                      </Link>
                    ))}
                  </div>
                )}

                <LearningDescription text={item.description} />
                <LearningProgress value={item.progress} label="Tiến độ lộ trình" />

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <ButtonLink href={`/learning/roadmaps/${item.id}`} variant="outline" aria-label={`Mở lộ trình ${item.title}`}>
                    Mở lộ trình
                  </ButtonLink>
                  <ButtonLink
                    href={`/learning/roadmaps/${item.id}/schedule`}
                    variant="outline"
                    aria-label={`Mở lịch học ${item.title}`}
                  >
                    <CalendarDays size={15} aria-hidden="true" />
                    Lịch học
                  </ButtonLink>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {linkDialogOpen && selectedProject && (
        <WorkspaceDialog
          title={`Gắn lộ trình vào ${selectedProject.quarterLabel}`}
          size="md"
          onClose={() => !busyRoadmapId && setLinkDialogOpen(false)}
        >
          <div className="space-y-3">
            <p className="text-xs text-slate-600">
              Chọn các lộ trình học tập thuộc dự án quý{' '}
              <strong>{selectedProject.quarterLabel}{selectedProject.name ? ` · ${selectedProject.name}` : ''}</strong>.
              Một lộ trình có thể thuộc nhiều dự án quý.
            </p>
            <ul className="max-h-72 space-y-1.5 overflow-y-auto">
              {roadmaps.map(roadmap => {
                const linked = roadmap.quarterProjectIds.includes(selectedProject.id);
                const busy = busyRoadmapId === roadmap.id;
                return (
                  <li key={roadmap.id}>
                    <label
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${
                        linked
                          ? 'border-teal-300 bg-teal-50/70 text-teal-950'
                          : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-teal-700"
                          checked={linked}
                          disabled={Boolean(busyRoadmapId)}
                          onChange={() => void toggleQuarterLink(roadmap.id, linked)}
                        />
                        <span className="truncate font-medium">{roadmap.title}</span>
                      </div>
                      {busy && <span className="text-xs text-slate-500">Đang lưu…</span>}
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => setLinkDialogOpen(false)}>Đóng</Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
