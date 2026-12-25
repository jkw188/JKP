import { getLearningQuarterProjects, getRoadmap, requireLearningAccess } from '@/lib/learning-management';
import { RoadmapDetailView } from '../_components/roadmap-detail-view';

export default async function RoadmapPage({ params }: { params: Promise<{ roadmapId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId } = await params;
  const [roadmap, quarterProjects] = await Promise.all([getRoadmap(roadmapId), getLearningQuarterProjects()]);

  return (
    <RoadmapDetailView
      roadmap={roadmap}
      quarterProjects={quarterProjects.items}
      canWrite={canWrite}
    />
  );
}
