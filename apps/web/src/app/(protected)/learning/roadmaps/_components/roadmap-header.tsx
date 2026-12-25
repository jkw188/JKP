import type { LearningQuarterProjectRef, RoadmapDto } from '@jkp/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LearningEditor } from './learning-editor';

export function RoadmapHeader({
  roadmap,
  canWrite,
  current,
  compact = false,
  quarterProjects = [],
  actions,
}: {
  roadmap: RoadmapDto;
  canWrite: boolean;
  current: 'subjects' | 'schedule';
  compact?: boolean;
  quarterProjects?: LearningQuarterProjectRef[];
  actions?: ReactNode;
}) {
  const path = `/learning/roadmaps/${roadmap.id}`;

  return (
    <header className="toolbar-bar">
      <div className="filter-group">
        <h1 className="section-title-accent">Lộ trình học tập</h1>
        <nav className="seg-tabs" aria-label="Mục lộ trình">
          <Link href="/learning/roadmaps" className="seg-btn">
            Danh sách lộ trình
          </Link>
          <Link
            href={path}
            className={`seg-btn max-w-52 truncate ${current === 'subjects' ? 'active' : ''}`}
            aria-current={current === 'subjects' ? 'page' : undefined}
            title={roadmap.title}
          >
            {roadmap.title}
          </Link>
          <Link
            href={`${path}/schedule`}
            className={`seg-btn ${current === 'schedule' ? 'active' : ''}`}
            aria-current={current === 'schedule' ? 'page' : undefined}
          >
            Lịch học
          </Link>
        </nav>
      </div>
      {(canWrite || actions) && (
        <div className="filter-group">
          {canWrite && (
            <LearningEditor
              kind="lộ trình"
              path={path}
              item={roadmap}
              quarterProjects={quarterProjects}
              triggerClassName={compact ? 'min-h-7 px-2.5 py-0.5 text-xs' : undefined}
            />
          )}
          {actions}
        </div>
      )}
    </header>
  );
}
