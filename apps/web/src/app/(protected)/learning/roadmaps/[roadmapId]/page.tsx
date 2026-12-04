import Link from 'next/link';
import { getRoadmap, requireLearningAccess } from '@/lib/learning-management';
import { LearningBreadcrumbs, LearningDescription, LearningProgress } from '../_components/learning-display';
import { LearningEditor } from '../_components/learning-editor';

export default async function RoadmapPage({ params }: { params: Promise<{ roadmapId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId } = await params;
  const { subjects, progress, ...roadmap } = await getRoadmap(roadmapId);
  const path = `/learning/roadmaps/${roadmap.id}`;

  return (
    <>
      <LearningBreadcrumbs links={[]} />
      <div className="space-y-8">
        <section className="space-y-4">
          <h1 className="wrap-break-word text-3xl font-bold tracking-tight">{roadmap.title}</h1>
          <LearningDescription text={roadmap.description} />
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <LearningProgress value={progress} label="Tiến độ lộ trình" />
          </div>
          {canWrite && <LearningEditor key={roadmap.id} kind="lộ trình" path={path} item={roadmap} />}
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-semibold">Môn học</h2>
          {canWrite && <LearningEditor key={roadmap.id} kind="môn học" path={`${path}/subjects`} />}
          {subjects.length === 0 ? (
            <p className="text-sm text-slate-700">Chưa có môn học.</p>
          ) : (
            <ul className="space-y-3">
              {subjects.map(subject => (
                <li key={subject.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <h3 className="min-w-0 wrap-break-word font-semibold">
                      <Link className="text-teal-800 hover:underline" href={`${path}/subjects/${subject.id}`}>{subject.title}</Link>
                    </h3>
                    <span className="text-sm text-slate-600">Thứ tự {subject.position}</span>
                  </div>
                  <LearningDescription text={subject.description} />
                  <LearningProgress value={subject.progress} label={`Tiến độ môn ${subject.title}`} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
