'use client';

import type { ActionLogProjects } from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { QuarterProjectSelect } from './quarter-project-select';

export function ActionLogQuarterBar({
  projects,
  selectedProjectId,
}: {
  projects: ActionLogProjects;
  selectedProjectId: string;
}) {
  const router = useRouter();
  return (
    <div className="shrink-0">
      <QuarterProjectSelect
        projects={projects}
        value={selectedProjectId}
        onChange={nextId => router.push(`/action-logs?projectId=${nextId}`)}
      />
    </div>
  );
}
