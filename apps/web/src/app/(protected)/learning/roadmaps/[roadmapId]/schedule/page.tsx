import { getLearningQuarterProjects, getLearningSchedule, getRoadmap, requireLearningAccess } from '@/lib/learning-management';
import { LearningSchedule } from '../../_components/learning-schedule';
import { RoadmapHeader } from '../../_components/roadmap-header';

export default async function RoadmapSchedulePage({ params }: { params: Promise<{ roadmapId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId } = await params;
  const [roadmap, schedule, quarterProjects] = await Promise.all([
    getRoadmap(roadmapId),
    getLearningSchedule(roadmapId),
    getLearningQuarterProjects(),
  ]);

  return (
    <section className="learning-pathway-page flex h-full min-h-0 w-full flex-1 flex-col gap-1.5 lg:overflow-hidden">
      <RoadmapHeader roadmap={roadmap} canWrite={canWrite} current="schedule" compact quarterProjects={quarterProjects.items} />
      <LearningSchedule roadmapPath={`/learning/roadmaps/${roadmap.id}`} schedule={schedule} canWrite={canWrite} />
    </section>
  );
}
