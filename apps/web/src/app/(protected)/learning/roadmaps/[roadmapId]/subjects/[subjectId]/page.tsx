import { ButtonLink } from '@/components/ui/button';
import { getRoadmap, getSubject, requireLearningAccess } from '@/lib/learning-management';
import { LearningBreadcrumbs, LearningDescription, LearningProgress, LessonStatusLabel } from '../../../_components/learning-display';
import { LearningEditor } from '../../../_components/learning-editor';

export default async function SubjectPage({ params }: { params: Promise<{ roadmapId: string; subjectId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId, subjectId } = await params;
  const [roadmap, subject] = await Promise.all([getRoadmap(roadmapId), getSubject(roadmapId, subjectId)]);
  const roadmapPath = `/learning/roadmaps/${roadmap.id}`;
  const subjectPath = `${roadmapPath}/subjects/${subject.id}`;
  const apiPath = `/learning/subjects/${subject.id}`;

  return (
    <section className="workspace-page">
      <LearningBreadcrumbs links={[{ href: roadmapPath, title: roadmap.title }]} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 wrap-break-word text-3xl font-bold tracking-tight">{subject.title}</h1>
        {canWrite && <LearningEditor kind="môn học" path={apiPath} item={subject} />}
      </header>
      <div className="workspace-panel space-y-4" role="region" aria-label="Nội dung môn học" tabIndex={0}>
        <LearningDescription text={subject.description} />
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <LearningProgress value={subject.progress} label="Tiến độ môn học" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Bài học</h2>
          {canWrite && <LearningEditor kind="bài học" path={`${apiPath}/lessons`} />}
        </div>
        {subject.lessons.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">Chưa có bài trong môn này.</p>
        ) : (
          <ul className="space-y-3">
            {subject.lessons.map(lesson => (
              <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div className="min-w-0 space-y-2">
                  <h3 className="wrap-break-word font-semibold">{lesson.title}</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-slate-600">Thứ tự {lesson.position}</span>
                    <LessonStatusLabel status={lesson.status} />
                  </div>
                  <LearningDescription text={lesson.description} />
                </div>
                <ButtonLink href={`${subjectPath}/lessons/${lesson.id}`} variant="outline" aria-label={`Mở bài ${lesson.title}`}>
                  Mở bài học
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
