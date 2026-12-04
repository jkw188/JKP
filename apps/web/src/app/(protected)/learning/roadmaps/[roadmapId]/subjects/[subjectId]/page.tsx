import Link from 'next/link';
import { getRoadmap, getSubject, requireLearningAccess } from '@/lib/learning-management';
import { LearningBreadcrumbs, LearningDescription, LearningProgress, LessonStatusLabel } from '../../../_components/learning-display';
import { LearningEditor } from '../../../_components/learning-editor';

export default async function SubjectPage({ params }: { params: Promise<{ roadmapId: string; subjectId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId, subjectId } = await params;
  const [roadmap, { lessons, progress, ...subject }] = await Promise.all([
    getRoadmap(roadmapId), getSubject(roadmapId, subjectId),
  ]);
  const roadmapPath = `/learning/roadmaps/${roadmap.id}`;
  const subjectPath = `${roadmapPath}/subjects/${subject.id}`;
  const apiPath = `/learning/subjects/${subject.id}`;

  return (
    <>
      <LearningBreadcrumbs links={[{ href: roadmapPath, title: roadmap.title }]} />
      <div className="space-y-8">
        <section className="space-y-4">
          <h1 className="wrap-break-word text-3xl font-bold tracking-tight">{subject.title}</h1>
          <p className="text-sm text-slate-600">Thứ tự {subject.position}</p>
          <LearningDescription text={subject.description} />
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <LearningProgress value={progress} label="Tiến độ môn học" />
          </div>
          {canWrite && <LearningEditor key={subject.id} kind="môn học" path={apiPath} item={subject} />}
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Bài học</h2>
          {canWrite && <LearningEditor key={subject.id} kind="bài học" path={`${apiPath}/lessons`} />}
          {lessons.length === 0 ? (
            <p className="text-sm text-slate-700">Chưa có bài trong môn này.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {lessons.map(lesson => (
                <li key={lesson.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                  <div className="min-w-0 space-y-1">
                    <h3 className="wrap-break-word font-semibold">
                      <Link href={`${subjectPath}/lessons/${lesson.id}`} className="text-teal-800 hover:underline">{lesson.title}</Link>
                    </h3>
                    <p className="text-sm text-slate-600">Thứ tự {lesson.position}</p>
                    <LearningDescription text={lesson.description} />
                  </div>
                  <LessonStatusLabel status={lesson.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
