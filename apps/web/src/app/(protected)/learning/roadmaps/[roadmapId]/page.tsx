import { ButtonLink } from '@/components/ui/button';
import { getLearningQuarterProjects, getRoadmap, requireLearningAccess } from '@/lib/learning-management';
import { LearningDescription, LearningProgress } from '../_components/learning-display';
import { LearningEditor } from '../_components/learning-editor';
import { RoadmapHeader } from '../_components/roadmap-header';

export default async function RoadmapPage({ params }: { params: Promise<{ roadmapId: string }> }) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId } = await params;
  const [roadmap, quarterProjects] = await Promise.all([getRoadmap(roadmapId), getLearningQuarterProjects()]);
  const path = `/learning/roadmaps/${roadmap.id}`;

  return (
    <section className="workspace-page">
      <RoadmapHeader roadmap={roadmap} canWrite={canWrite} current="subjects" quarterProjects={quarterProjects.items} />
      <section className="workspace-panel space-y-4" aria-labelledby="roadmap-subjects" tabIndex={0}>
        <LearningDescription text={roadmap.description} />
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <LearningProgress value={roadmap.progress} label="Tiến độ lộ trình" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="roadmap-subjects" className="text-xl font-semibold">Môn học</h2>
          {canWrite && <LearningEditor kind="môn học" path={`${path}/subjects`} />}
        </div>
        {roadmap.subjects.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">Chưa có môn học.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {roadmap.subjects.map(subject => (
              <li key={subject.id} className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="wrap-break-word font-semibold">{subject.title}</h3>
                <LearningDescription text={subject.description} />
                <LearningProgress value={subject.progress} label={`Tiến độ ${subject.title}`} />
                <ButtonLink href={`${path}/subjects/${subject.id}`} variant="outline" aria-label={`Mở môn ${subject.title}`}>
                  Mở môn học
                </ButtonLink>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
