import 'server-only';
import { Permission, type RoadmapDetailDto, type RoadmapList, type SubjectDetailDto } from '@jkp/contracts';
import { notFound, redirect } from 'next/navigation';
import { ApiError } from './api';
import { authenticatedGet, requireSession } from './session';

export async function requireLearningAccess() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.LearningRead)) redirect('/access-denied');
  return { canWrite: permissions.includes(Permission.LearningWrite) };
}

async function readLearningData<T>(path: string): Promise<T> {
  try {
    return await authenticatedGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/login');
      if (error.status === 403) redirect('/access-denied');
      if (error.status === 404) notFound();
    }
    throw error;
  }
}

export const getRoadmaps = () => readLearningData<RoadmapList>('/learning/roadmaps');
export const getRoadmap = (id: string) => readLearningData<RoadmapDetailDto>(`/learning/roadmaps/${encodeURIComponent(id)}`);

export async function getSubject(roadmapId: string, subjectId: string) {
  const subject = await readLearningData<SubjectDetailDto>(`/learning/subjects/${encodeURIComponent(subjectId)}`);
  if (subject.roadmapId !== roadmapId) notFound();
  return subject;
}
