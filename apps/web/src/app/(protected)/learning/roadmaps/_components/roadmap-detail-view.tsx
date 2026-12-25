'use client';

import type { LearningQuarterProjectRef, RoadmapDetailDto } from '@jkp/contracts';
import { ArrowRight, BookOpen, CalendarDays, CalendarRange } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { matchesSearch } from '@/lib/search';
import { getProgressBadge, LearningDescription } from './learning-display';
import { LearningEditor } from './learning-editor';
import { RoadmapHeader } from './roadmap-header';

type SubjectFilter = 'ALL' | 'IN_PROGRESS' | 'NOT_STARTED' | 'COMPLETED';

function getSubjectBucket(subject: RoadmapDetailDto['subjects'][number]): Exclude<SubjectFilter, 'ALL'> {
  const { completedLessons, totalLessons } = subject.progress;
  if (totalLessons > 0 && completedLessons === totalLessons) return 'COMPLETED';
  if (completedLessons > 0) return 'IN_PROGRESS';
  return 'NOT_STARTED';
}

export function RoadmapDetailView({
  roadmap,
  quarterProjects,
  canWrite,
}: {
  roadmap: RoadmapDetailDto;
  quarterProjects: LearningQuarterProjectRef[];
  canWrite: boolean;
}) {
  const path = `/learning/roadmaps/${roadmap.id}`;
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SubjectFilter>('ALL');

  const counts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;
    for (const subject of roadmap.subjects) {
      const bucket = getSubjectBucket(subject);
      if (bucket === 'COMPLETED') completed++;
      else if (bucket === 'IN_PROGRESS') inProgress++;
      else notStarted++;
    }
    return { all: roadmap.subjects.length, completed, inProgress, notStarted };
  }, [roadmap.subjects]);

  const filteredSubjects = useMemo(() => {
    return roadmap.subjects.filter(subject => {
      if (statusFilter !== 'ALL' && getSubjectBucket(subject) !== statusFilter) return false;
      if (!query.trim()) return true;
      return matchesSearch(`${subject.title} ${subject.description ?? ''} #${subject.position}`, query);
    });
  }, [roadmap.subjects, query, statusFilter]);

  const roadmapBadge = getProgressBadge(roadmap.progress);
  const { completedLessons, totalLessons, progressPercent } = roadmap.progress;
  const remainingLessons = Math.max(0, totalLessons - completedLessons);
  const isDone = totalLessons > 0 && completedLessons === totalLessons;
  const hasFilters = query.trim().length > 0 || statusFilter !== 'ALL';

  const filterTabs: { id: SubjectFilter; label: string; count: number }[] = [
    { id: 'ALL', label: 'Tất cả', count: counts.all },
    { id: 'IN_PROGRESS', label: 'Đang học', count: counts.inProgress },
    { id: 'NOT_STARTED', label: 'Chưa học', count: counts.notStarted },
    { id: 'COMPLETED', label: 'Hoàn tất', count: counts.completed },
  ];

  return (
    <section className="workspace-page">
      <RoadmapHeader
        roadmap={roadmap}
        canWrite={canWrite}
        current="subjects"
        quarterProjects={quarterProjects}
        actions={canWrite ? <LearningEditor kind="môn học" path={`${path}/subjects`} /> : undefined}
      />

      <div className="workspace-panel space-y-3" aria-labelledby="roadmap-subjects" tabIndex={0}>
        <section className="card space-y-3.5" aria-label="Tổng quan lộ trình">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 wrap-break-word text-[15.5px] font-bold tracking-[-0.01em] text-[#f1f5fb]">
                  {roadmap.title}
                </h2>
                <span className={roadmapBadge.className}>{roadmapBadge.label}</span>
              </div>

              {roadmap.quarterProjects.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {roadmap.quarterProjects.map(project => (
                    <Link
                      key={project.id}
                      href={`/quarter-projects/${project.id}`}
                      className="badge badge-cyan transition-opacity hover:opacity-85"
                    >
                      <CalendarRange size={11} aria-hidden="true" />
                      <span>
                        {project.quarterLabel}
                        {project.name ? ` · ${project.name}` : ''}
                      </span>
                    </Link>
                  ))}
                </div>
              )}

              <LearningDescription text={roadmap.description} />
            </div>

            <div className="filter-group shrink-0">
              <ButtonLink href={`${path}/schedule`} variant="outline">
                <CalendarDays size={14} aria-hidden="true" />
                Mở lịch học
              </ButtonLink>
            </div>
          </div>

          <dl className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="kpi-box">
              <dt className="kpi-lbl">Tiến độ lộ trình</dt>
              <dd
                className={`kpi-val ${
                  isDone ? 'text-[#2ecc8f]' : 'text-[#64c5eb]'
                }`}
              >
                {progressPercent}%
              </dd>
              <div
                className="prog-track mt-2"
                role="progressbar"
                aria-label="Tiến độ lộ trình"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="prog-fill"
                  style={{
                    width: `${progressPercent}%`,
                    ...(isDone
                      ? {
                          background: 'linear-gradient(90deg, #25b37c, #5be3ac)',
                          boxShadow: '0 0 8px rgba(46, 204, 143, 0.35)',
                        }
                      : undefined),
                  }}
                />
              </div>
            </div>

            <div className="kpi-box">
              <dt className="kpi-lbl">Môn học</dt>
              <dd className="kpi-val text-[#f1f5fb]">{counts.all}</dd>
              <p className="mt-1 text-[11px] text-[#99a8c6]">
                {counts.all === 0
                  ? 'Chưa có môn học'
                  : `${counts.completed} hoàn tất · ${counts.inProgress} đang học`}
              </p>
            </div>

            <div className="kpi-box">
              <dt className="kpi-lbl">Bài học hoàn tất</dt>
              <dd className={`kpi-val ${isDone ? 'text-[#2ecc8f]' : 'text-[#a6e3f7]'}`}>
                {completedLessons}/{totalLessons}
              </dd>
              <p className="mt-1 text-[11px] text-[#99a8c6]">
                {totalLessons === 0
                  ? 'Chưa có bài học'
                  : remainingLessons === 0
                    ? 'Đã hoàn thành toàn bộ'
                    : `Còn ${remainingLessons} bài chưa xong`}
              </p>
            </div>

            <div className="kpi-box">
              <dt className="kpi-lbl">Dự án quý liên kết</dt>
              <dd className="kpi-val text-[#f1f5fb]">{roadmap.quarterProjects.length}</dd>
              <p className="mt-1 truncate text-[11px] text-[#99a8c6]">
                {roadmap.quarterProjects.length > 0
                  ? roadmap.quarterProjects.map(project => project.quarterLabel).join(', ')
                  : 'Chưa gắn dự án quý'}
              </p>
            </div>
          </dl>
        </section>

        <section className="space-y-2.5" aria-labelledby="roadmap-subjects">
          <div className="toolbar-bar py-2.5!">
            <div className="filter-group">
              <h2 id="roadmap-subjects" className="section-title-accent">
                Môn học trong lộ trình
              </h2>
              <span className="badge badge-mono">{counts.all} môn</span>
            </div>

            {roadmap.subjects.length > 0 && (
              <div className="filter-group">
                <input
                  type="search"
                  aria-label="Tìm môn học"
                  placeholder="Tìm môn học…"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  className="w-full! sm:w-48!"
                />
                <div className="seg-tabs" role="group" aria-label="Lọc trạng thái môn học">
                  {filterTabs.map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`seg-btn ${statusFilter === tab.id ? 'active' : ''}`}
                      aria-pressed={statusFilter === tab.id}
                      onClick={() => setStatusFilter(tab.id)}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {roadmap.subjects.length === 0 ? (
            <div className="card flex flex-col items-start gap-3 py-6">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[4px] border border-[#64c5eb]/30 bg-[#64c5eb]/12 text-[#64c5eb]">
                  <BookOpen size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold text-[#f1f5fb]">Chưa có môn học nào</p>
                  <p className="text-xs text-[#99a8c6]">
                    Thêm môn học để chia nhỏ lộ trình và theo dõi tiến độ từng bài học.
                  </p>
                </div>
              </div>
              {canWrite && <LearningEditor kind="môn học" path={`${path}/subjects`} />}
            </div>
          ) : filteredSubjects.length === 0 ? (
            <div className="card flex flex-wrap items-center justify-between gap-3 py-5">
              <p className="text-[13px] text-[#a2b0cc]">
                Không tìm thấy môn học nào phù hợp với bộ lọc hiện tại.
              </p>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuery('');
                    setStatusFilter('ALL');
                  }}
                >
                  Xóa bộ lọc
                </Button>
              )}
            </div>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {filteredSubjects.map(subject => {
                const subjectBadge = getProgressBadge(subject.progress);
                const subjectDone =
                  subject.progress.totalLessons > 0 &&
                  subject.progress.completedLessons === subject.progress.totalLessons;

                return (
                  <li
                    key={subject.id}
                    className="card flex min-w-0 flex-col gap-3 border border-[#414b69]/45 transition-colors hover:border-[#64c5eb]/45"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2">
                        <span className="badge badge-cyan badge-mono mt-0.5 shrink-0">
                          #{subject.position}
                        </span>
                        <h3 className="min-w-0 wrap-break-word text-[13.5px] font-bold leading-snug text-[#f1f5fb]">
                          <Link
                            href={`${path}/subjects/${subject.id}`}
                            className="transition-colors hover:text-[#a6e3f7]"
                          >
                            {subject.title}
                          </Link>
                        </h3>
                      </div>
                      <span className={`${subjectBadge.className} shrink-0`}>{subjectBadge.label}</span>
                    </div>

                    {subject.description && (
                      <LearningDescription text={subject.description} className="line-clamp-2 text-[12px]" />
                    )}

                    <div className="mt-auto space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
                        <span className="text-[#99a8c6] tabular-nums">
                          {subject.progress.completedLessons}/{subject.progress.totalLessons} bài hoàn tất
                          {subject.progress.totalLessons === 0 && ' · Chưa có bài'}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold tabular-nums ${
                            subjectDone ? 'text-[#2ecc8f]' : 'text-[#a6e3f7]'
                          }`}
                        >
                          {subject.progress.progressPercent}%
                        </span>
                      </div>
                      <div
                        className="prog-track"
                        role="progressbar"
                        aria-label={`Tiến độ ${subject.title}`}
                        aria-valuenow={subject.progress.progressPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="prog-fill"
                          style={{
                            width: `${subject.progress.progressPercent}%`,
                            ...(subjectDone
                              ? {
                                  background: 'linear-gradient(90deg, #25b37c, #5be3ac)',
                                  boxShadow: '0 0 8px rgba(46, 204, 143, 0.35)',
                                }
                              : undefined),
                          }}
                        />
                      </div>
                    </div>

                    <div className="filter-group border-t border-[#94aed7]/10 pt-2.5">
                      <ButtonLink
                        href={`${path}/subjects/${subject.id}`}
                        aria-label={`Mở môn ${subject.title}`}
                      >
                        Mở môn học
                        <ArrowRight size={14} aria-hidden="true" />
                      </ButtonLink>
                      {canWrite && (
                        <LearningEditor
                          kind="môn học"
                          path={`/learning/subjects/${subject.id}`}
                          item={subject}
                          triggerLabel="Sửa"
                          triggerAriaLabel={`Sửa môn ${subject.title}`}
                        />
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
