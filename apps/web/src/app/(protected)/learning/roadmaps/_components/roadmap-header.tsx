import type { LearningQuarterProjectRef, RoadmapDto } from '@jkp/contracts';
import Link from 'next/link';
import { LearningBreadcrumbs } from './learning-display';
import { LearningEditor } from './learning-editor';

export function RoadmapHeader({
  roadmap,
  canWrite,
  current,
  compact = false,
  quarterProjects = [],
}: {
  roadmap: RoadmapDto;
  canWrite: boolean;
  current: 'subjects' | 'schedule';
  compact?: boolean;
  quarterProjects?: LearningQuarterProjectRef[];
}) {
  const path = `/learning/roadmaps/${roadmap.id}`;
  const sections = [
    { id: 'subjects', href: path, label: 'Môn học' },
    { id: 'schedule', href: `${path}/schedule`, label: 'Lịch học' },
  ];

  if (compact) {
    return (
      <header className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Lộ trình học tập</h1>
          <nav className="seg-tabs" aria-label="Mục lộ trình">
            <Link href="/learning/roadmaps" className="seg-btn">Danh sách lộ trình</Link>
            <Link href={path} className="seg-btn max-w-52 truncate" title="Mở môn học">{roadmap.title}</Link>
            <Link href={path + '/schedule'} className="seg-btn active" aria-current="page">Lịch học</Link>
          </nav>
        </div>
        {canWrite && (
          <LearningEditor
            kind="lộ trình"
            path={path}
            item={roadmap}
            quarterProjects={quarterProjects}
            triggerClassName="min-h-7 px-2.5 py-0.5 text-xs"
          />
        )}
      </header>
    );
  }

  return (
    <>
      <LearningBreadcrumbs links={[]} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <h1 className="min-w-0 wrap-break-word text-3xl font-bold tracking-tight">{roadmap.title}</h1>
          {roadmap.quarterProjects.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {roadmap.quarterProjects.map(project => (
                <Link
                  key={project.id}
                  href={`/quarter-projects/${project.id}`}
                  className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900 hover:bg-teal-100"
                >
                  {project.quarterLabel}{project.name ? ` · ${project.name}` : ''}
                </Link>
              ))}
            </div>
          )}
        </div>
        {canWrite && <LearningEditor kind="lộ trình" path={path} item={roadmap} quarterProjects={quarterProjects} />}
      </header>
      <nav aria-label="Mục lộ trình" className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {sections.map(({ id, href, label }) => (
          <Link key={id} href={href} aria-current={current === id ? 'page' : undefined}
            className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-white focus-visible:outline-2 focus-visible:outline-teal-700 aria-[current=page]:bg-teal-800 aria-[current=page]:text-white">
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
