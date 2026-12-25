import type { LessonStatus } from '@jkp/contracts';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { getRoadmap, getSubject, requireLearningAccess } from '@/lib/learning-management';
import {
  LearningDescription,
  LearningProgress,
  lessonStatusLabels,
  LessonStatusLabel,
} from '../../../../../_components/learning-display';
import { LearningEditor } from '../../../../../_components/learning-editor';

const statusDotClass: Record<LessonStatus, string> = {
  NOT_STARTED: 'bg-[#637191]',
  IN_PROGRESS: 'bg-[#f0b860]',
  COMPLETED: 'bg-[#2ecc8f]',
};

export default async function LessonPage({ params }: {
  params: Promise<{ roadmapId: string; subjectId: string; lessonId: string }>;
}) {
  const { canWrite } = await requireLearningAccess();
  const { roadmapId, subjectId, lessonId } = await params;
  const [roadmap, subject] = await Promise.all([getRoadmap(roadmapId), getSubject(roadmapId, subjectId)]);
  const currentIndex = subject.lessons.findIndex(item => item.id === lessonId);
  const lesson = currentIndex >= 0 ? subject.lessons[currentIndex] : undefined;
  if (!lesson) notFound();

  const prevLesson = currentIndex > 0 ? subject.lessons[currentIndex - 1] : null;
  const nextLesson = currentIndex < subject.lessons.length - 1 ? subject.lessons[currentIndex + 1] : null;
  const roadmapPath = `/learning/roadmaps/${roadmap.id}`;
  const subjectPath = `${roadmapPath}/subjects/${subject.id}`;

  return (
    <section className="workspace-page">
      <header className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Lộ trình học tập</h1>
          <nav className="seg-tabs" aria-label="Đường dẫn bài học">
            <Link href="/learning/roadmaps" className="seg-btn">
              Danh sách lộ trình
            </Link>
            <Link href={roadmapPath} className="seg-btn max-w-40 truncate" title={roadmap.title}>
              {roadmap.title}
            </Link>
            <Link href={subjectPath} className="seg-btn max-w-44 truncate" title={subject.title}>
              {subject.title}
            </Link>
            <Link
              href={`${subjectPath}/lessons/${lesson.id}`}
              className="seg-btn active max-w-44 truncate"
              aria-current="page"
              title={lesson.title}
            >
              Bài #{lesson.position}
            </Link>
            <Link href={`${roadmapPath}/schedule`} className="seg-btn">
              Lịch học
            </Link>
          </nav>
        </div>

        <div className="filter-group">
          {prevLesson && (
            <ButtonLink
              href={`${subjectPath}/lessons/${prevLesson.id}`}
              variant="outline"
              title={`Bài trước: ${prevLesson.title}`}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Bài trước
            </ButtonLink>
          )}
          {nextLesson && (
            <ButtonLink
              href={`${subjectPath}/lessons/${nextLesson.id}`}
              variant="outline"
              title={`Bài sau: ${nextLesson.title}`}
            >
              Bài sau
              <ChevronRight size={14} aria-hidden="true" />
            </ButtonLink>
          )}
          <ButtonLink href={subjectPath} variant="outline">
            <ArrowLeft size={14} aria-hidden="true" />
            Về môn học
          </ButtonLink>
        </div>
      </header>

      <div className="workspace-panel" role="region" aria-label="Nội dung bài học" tabIndex={0}>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-3">
            <section className="card space-y-2.5" aria-label="Thông tin bài học">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-cyan badge-mono">Thứ tự #{lesson.position}</span>
                <LessonStatusLabel status={lesson.status} />
              </div>
              <h2 className="wrap-break-word text-[16px] font-bold tracking-[-0.01em] text-[#f1f5fb]">
                {lesson.title}
              </h2>
              <LearningDescription text={lesson.description} />
            </section>

            {canWrite ? (
              <section className="card" aria-label="Chỉnh sửa bài học">
                <LearningEditor
                  key={lesson.id}
                  kind="bài học"
                  path={`/learning/lessons/${lesson.id}`}
                  item={lesson}
                />
              </section>
            ) : (
              <section className="card space-y-2.5" aria-label="Ghi chú tiến độ">
                <h2 className="section-title-accent">Ghi chú tiến độ</h2>
                {lesson.progressNote ? (
                  <LearningDescription text={lesson.progressNote} />
                ) : (
                  <p className="text-xs text-[#99a8c6]">Chưa có ghi chú tiến độ.</p>
                )}
              </section>
            )}
          </div>

          <aside className="min-w-0 space-y-3" aria-label="Tiến độ và danh sách bài học">
            <section className="card space-y-3.5">
              <h2 className="section-title-accent">Tiến độ học tập</h2>
              <LearningProgress value={subject.progress} label="Tiến độ môn học" />
              <div className="border-t border-[#94aed7]/15 pt-3.5">
                <LearningProgress value={roadmap.progress} label="Tiến độ lộ trình" />
              </div>
            </section>

            <section className="card space-y-2.5">
              <div className="section-head mb-0">
                <h2 className="section-title-accent">Bài học trong môn</h2>
                <span className="badge badge-mono">{subject.lessons.length} bài</span>
              </div>
              <ul className="max-h-80 space-y-1 overflow-y-auto pr-0.5">
                {subject.lessons.map(item => {
                  const isCurrent = item.id === lesson.id;
                  return (
                    <li key={item.id}>
                      <Link
                        href={`${subjectPath}/lessons/${item.id}`}
                        aria-current={isCurrent ? 'page' : undefined}
                        className={`flex items-center gap-2 rounded-[4px] border px-2.5 py-2 text-xs transition-colors ${
                          isCurrent
                            ? 'border-[#64c5eb]/50 bg-[#64c5eb]/14 text-[#f1f5fb]'
                            : 'border-transparent bg-[#2e3651] text-[#a2b0cc] hover:border-[#414b69] hover:text-[#f1f5fb]'
                        }`}
                      >
                        <span
                          className={`size-2 shrink-0 rounded-full ${statusDotClass[item.status]}`}
                          title={lessonStatusLabels[item.status]}
                          aria-label={lessonStatusLabels[item.status]}
                        />
                        <span className="shrink-0 font-mono text-[11px] text-[#99a8c6]">
                          #{item.position}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </section>
  );
}
