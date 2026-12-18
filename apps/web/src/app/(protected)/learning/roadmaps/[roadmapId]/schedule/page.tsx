import { getLearningSchedule, getRoadmap, requireLearningAccess } from '@/lib/learning-management';
import { LearningSchedule } from '../../_components/learning-schedule';
import { RoadmapHeader } from '../../_components/roadmap-header';

export default async function RoadmapSchedulePage({ params }: { params: Promise<{ roadmapId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId } = await params;
  const [roadmap, schedule] = await Promise.all([getRoadmap(roadmapId), getLearningSchedule(roadmapId)]);

  return (
    <section className="workspace-page learning-pathway-page">
      <RoadmapHeader roadmap={roadmap} canWrite={canWrite} current="schedule" />
      <LearningSchedule roadmapPath={`/learning/roadmaps/${roadmap.id}`} schedule={schedule} canWrite={canWrite} />
    </section>
  );
}
