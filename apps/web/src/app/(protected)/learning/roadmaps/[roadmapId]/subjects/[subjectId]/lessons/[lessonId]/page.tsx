import { notFound } from 'next/navigation';
import { getRoadmap, getSubject, requireLearningAccess } from '@/lib/learning-management';
import { LearningBreadcrumbs, LearningDescription, LearningProgress, LessonStatusLabel } from '../../../../../_components/learning-display';
import { LearningEditor } from '../../../../../_components/learning-editor';

export default async function LessonPage({ params }: {
  params: Promise<{ roadmapId: string; subjectId: string; lessonId: string }>;
}) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId, subjectId, lessonId } = await params;
  const [roadmap, subject] = await Promise.all([getRoadmap(roadmapId), getSubject(roadmapId, subjectId)]);
  const lesson = subject.lessons.find(item => item.id === lessonId);
  if (!lesson) notFound();

  const roadmapPath = `/learning/roadmaps/${roadmap.id}`;
  return (
    <section className="workspace-page">
      <LearningBreadcrumbs links={[
        { href: roadmapPath, title: roadmap.title },
        { href: `${roadmapPath}/subjects/${subject.id}`, title: subject.title },
      ]} />
      <h1 className="wrap-break-word text-3xl font-bold tracking-tight">{lesson.title}</h1>
      <div className="workspace-panel space-y-4" role="region" aria-label="Nội dung bài học" tabIndex={0}>
        <div className="flex flex-wrap items-center gap-3">
          <LessonStatusLabel status={lesson.status} />
          <span className="text-sm text-slate-600">Thứ tự {lesson.position}</span>
        </div>
        <LearningDescription text={lesson.description} />
        {canWrite ? (
          <LearningEditor key={lesson.id} kind="bài học" path={`/learning/lessons/${lesson.id}`} item={lesson} />
        ) : lesson.progressNote && (
          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold">Ghi chú tiến độ</h2>
            <LearningDescription text={lesson.progressNote} />
          </section>
        )}
        <div className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
          <LearningProgress value={subject.progress} label="Tiến độ môn học" />
          <LearningProgress value={roadmap.progress} label="Tiến độ lộ trình" />
        </div>
      </div>
    </section>
  );
}
