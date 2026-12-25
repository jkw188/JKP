import { getRoadmap, getSubject, requireLearningAccess } from '@/lib/learning-management';
import { SubjectDetailView } from '../../../_components/subject-detail-view';

export default async function SubjectPage({ params }: { params: Promise<{ roadmapId: string; subjectId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId, subjectId } = await params;
  const [roadmap, subject] = await Promise.all([getRoadmap(roadmapId), getSubject(roadmapId, subjectId)]);

  return <SubjectDetailView roadmap={roadmap} subject={subject} canWrite={canWrite} />;
}
