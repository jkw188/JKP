import type { RoadmapDto } from '@jkp/contracts';
import Link from 'next/link';
import { LearningBreadcrumbs } from './learning-display';
import { LearningEditor } from './learning-editor';

export function RoadmapHeader({ roadmap, canWrite, current }: {
  roadmap: RoadmapDto;
  canWrite: boolean;
  current: 'subjects' | 'schedule';
}) {
  const path = `/learning/roadmaps/${roadmap.id}`;
  const sections = [
    { id: 'subjects', href: path, label: 'Môn học' },
    { id: 'schedule', href: `${path}/schedule`, label: 'Lịch học' },
  ];

  return (
    <>
      <LearningBreadcrumbs links={[]} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 wrap-break-word text-3xl font-bold tracking-tight">{roadmap.title}</h1>
        {canWrite && <LearningEditor kind="lộ trình" path={path} item={roadmap} />}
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
