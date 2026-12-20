import { getLearningQuarterProjects, getRoadmaps, requireLearningAccess } from '@/lib/learning-management';
import { RoadmapsBrowser } from './_components/roadmaps-browser';

type SearchParams = { quarterProjectId?: string | string[] };

export default async function RoadmapsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { canWrite } = await requireLearningAccess();
  const [{ items }, quarterProjects, params] = await Promise.all([
    getRoadmaps(),
    getLearningQuarterProjects(),
    searchParams,
  ]);

  const requestedProjectId = Array.isArray(params.quarterProjectId)
    ? params.quarterProjectId[0]
    : params.quarterProjectId;

  return (
    <RoadmapsBrowser
      roadmaps={items}
      quarterProjects={quarterProjects}
      initialQuarterProjectId={requestedProjectId ?? null}
      canWrite={canWrite}
    />
  );
}
