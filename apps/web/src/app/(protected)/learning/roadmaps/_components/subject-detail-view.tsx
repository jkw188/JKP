'use client';

import {
  lessonStatusSchema,
  type LessonDto,
  type LessonStatus,
  type RoadmapDetailDto,
  type SubjectDetailDto,
} from '@jkp/contracts';
import { ArrowLeft, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Glyph } from '@/components/ui/glyph';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, apiMessage } from '@/lib/api';
import { matchesSearch } from '@/lib/search';
import {
  getProgressBadge,
  LearningDescription,
  lessonStatusLabels,
  LessonStatusLabel,
} from './learning-display';
import { LearningEditor } from './learning-editor';

type LessonFilter = 'ALL' | LessonStatus;

const inlineStatusSelectClass: Record<LessonStatus, string> = {
  NOT_STARTED:
    'border-[#526786] bg-[#262d46] text-[#a2b0cc]! hover:border-[#64c5eb]/50',
  IN_PROGRESS:
    'border-[#f0b860]/40 bg-[#f0b860]/14 text-[#f0b860]! hover:border-[#f0b860]/70',
  COMPLETED:
    'border-[#2ecc8f]/40 bg-[#2ecc8f]/14 text-[#6de6b5]! hover:border-[#2ecc8f]/70',
};

export function SubjectDetailView({
  roadmap,
  subject,
  canWrite,
}: {
  roadmap: RoadmapDetailDto;
  subject: SubjectDetailDto;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [, startRefresh] = useTransition();

  const [lessons, setLessons] = useState<LessonDto[]>(subject.lessons);
  useEffect(() => {
    setLessons(subject.lessons);
  }, [subject.lessons]);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<LessonFilter>('ALL');
  const [compact, setCompact] = useState(false);
  const [updatingLessonId, setUpdatingLessonId] = useState<string | null>(null);

  const roadmapPath = `/learning/roadmaps/${roadmap.id}`;
  const subjectPath = `${roadmapPath}/subjects/${subject.id}`;
  const apiPath = `/learning/subjects/${subject.id}`;

  const currentSubjectIndex = useMemo(
    () => roadmap.subjects.findIndex(item => item.id === subject.id),
    [roadmap.subjects, subject.id],
  );
  const prevSubject = currentSubjectIndex > 0 ? roadmap.subjects[currentSubjectIndex - 1] : null;
  const nextSubject =
    currentSubjectIndex >= 0 && currentSubjectIndex < roadmap.subjects.length - 1
      ? roadmap.subjects[currentSubjectIndex + 1]
      : null;

  const counts = useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;
    for (const lesson of lessons) {
      if (lesson.status === 'COMPLETED') completed++;
      else if (lesson.status === 'IN_PROGRESS') inProgress++;
      else notStarted++;
    }
    const all = lessons.length;
    const progressPercent = all === 0 ? 0 : Math.floor((100 * completed) / all);
    return { all, completed, inProgress, notStarted, progressPercent };
  }, [lessons]);

  const filteredLessons = useMemo(() => {
    return lessons.filter(lesson => {
      if (statusFilter !== 'ALL' && lesson.status !== statusFilter) return false;
      if (!query.trim()) return true;
      return matchesSearch(
        `${lesson.title} ${lesson.description ?? ''} ${lesson.progressNote ?? ''} #${lesson.position}`,
        query,
      );
    });
  }, [lessons, query, statusFilter]);

  const subjectBadge = getProgressBadge({
    completedLessons: counts.completed,
    totalLessons: counts.all,
    progressPercent: counts.progressPercent,
  });
  const isDone = counts.all > 0 && counts.completed === counts.all;
  const hasFilters = query.trim().length > 0 || statusFilter !== 'ALL';

  async function changeLessonStatus(lesson: LessonDto, nextStatus: LessonStatus) {
    if (!canWrite || updatingLessonId || lesson.status === nextStatus) return;
    const previousStatus = lesson.status;
    setUpdatingLessonId(lesson.id);
    setLessons(current =>
      current.map(item => (item.id === lesson.id ? { ...item, status: nextStatus } : item)),
    );
    try {
      await api<LessonDto>(`/learning/lessons/${lesson.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success(`Đã chuyển “${lesson.title}” sang ${lessonStatusLabels[nextStatus]}.`);
      startRefresh(() => router.refresh());
    } catch (error) {
      setLessons(current =>
        current.map(item => (item.id === lesson.id ? { ...item, status: previousStatus } : item)),
      );
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
      }
      toast.error(apiMessage(error));
    } finally {
      setUpdatingLessonId(null);
    }
  }

  const filterTabs: { id: LessonFilter; label: string; count: number }[] = [
    { id: 'ALL', label: 'Tất cả', count: counts.all },
    { id: 'NOT_STARTED', label: 'Chưa học', count: counts.notStarted },
    { id: 'IN_PROGRESS', label: 'Đang học', count: counts.inProgress },
    { id: 'COMPLETED', label: 'Hoàn tất', count: counts.completed },
  ];

  return (
    <section className="workspace-page">
      <header className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Lộ trình học tập</h1>
          <nav className="seg-tabs" aria-label="Đường dẫn môn học">
            <Link href="/learning/roadmaps" className="seg-btn">
              Danh sách lộ trình
            </Link>
            <Link href={roadmapPath} className="seg-btn max-w-44 truncate" title={roadmap.title}>
              {roadmap.title}
            </Link>
            <Link
              href={subjectPath}
              className="seg-btn active max-w-48 truncate"
              aria-current="page"
              title={subject.title}
            >
              {subject.title}
            </Link>
            <Link href={`${roadmapPath}/schedule`} className="seg-btn">
              Lịch học
            </Link>
          </nav>
        </div>

        {canWrite && (
          <div className="filter-group">
            <LearningEditor kind="môn học" path={apiPath} item={subject} />
            <LearningEditor kind="bài học" path={`${apiPath}/lessons`} />
          </div>
        )}
      </header>

      {roadmap.subjects.length > 1 && (
        <div className="toolbar-bar quarter-switcher">
          <div className="filter-group">
            {prevSubject ? (
              <ButtonLink
                href={`${roadmapPath}/subjects/${prevSubject.id}`}
                variant="outline"
                title={prevSubject.title}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                Môn trước
              </ButtonLink>
            ) : (
              <Button type="button" variant="outline" disabled>
                <ChevronLeft size={15} aria-hidden="true" />
                Môn trước
              </Button>
            )}

            <select
              aria-label="Chuyển nhanh môn học trong lộ trình"
              value={subject.id}
              onChange={event => {
                const targetId = event.target.value;
                if (targetId && targetId !== subject.id) {
                  router.push(`${roadmapPath}/subjects/${targetId}`);
                }
              }}
              className="max-w-72 truncate"
            >
              {roadmap.subjects.map(item => (
                <option key={item.id} value={item.id}>
                  #{item.position} · {item.title} ({item.progress.progressPercent}%)
                </option>
              ))}
            </select>

            {nextSubject ? (
              <ButtonLink
                href={`${roadmapPath}/subjects/${nextSubject.id}`}
                variant="outline"
                title={nextSubject.title}
              >
                Môn sau
                <ChevronRight size={15} aria-hidden="true" />
              </ButtonLink>
            ) : (
              <Button type="button" variant="outline" disabled>
                Môn sau
                <ChevronRight size={15} aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="filter-group">
            <span className="badge badge-mono">
              Môn {currentSubjectIndex + 1}/{roadmap.subjects.length}
            </span>
            <ButtonLink href={roadmapPath} variant="outline">
              <ArrowLeft size={14} aria-hidden="true" />
              Về lộ trình
            </ButtonLink>
          </div>
        </div>
      )}

      <div className="workspace-panel space-y-3" role="region" aria-label="Nội dung môn học" tabIndex={0}>
        <section className="card space-y-3.5" aria-label="Tổng quan môn học">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-cyan badge-mono">#{subject.position}</span>
                <h2 className="min-w-0 wrap-break-word text-[15.5px] font-bold tracking-[-0.01em] text-[#f1f5fb]">
                  {subject.title}
                </h2>
                <span className={subjectBadge.className}>{subjectBadge.label}</span>
              </div>
              <LearningDescription text={subject.description} />
            </div>

            {roadmap.subjects.length <= 1 && (
              <div className="filter-group shrink-0">
                <ButtonLink href={roadmapPath} variant="outline">
                  <ArrowLeft size={14} aria-hidden="true" />
                  Về lộ trình
                </ButtonLink>
              </div>
            )}
          </div>

          <dl className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="kpi-box">
              <dt className="kpi-lbl">Tiến độ môn học</dt>
              <dd
                className={`kpi-val ${
                  isDone ? 'text-[#2ecc8f]' : 'text-[#64c5eb]'
                }`}
              >
                {counts.progressPercent}%
              </dd>
              <div
                className="prog-track mt-2"
                role="progressbar"
                aria-label="Tiến độ môn học"
                aria-valuenow={counts.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="prog-fill"
                  style={{
                    width: `${counts.progressPercent}%`,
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
              <dt className="kpi-lbl">Hoàn tất</dt>
              <dd className="kpi-val text-[#2ecc8f]">{counts.completed}</dd>
              <p className="mt-1 text-[11px] text-[#99a8c6]">trên tổng {counts.all} bài học</p>
            </div>

            <div className="kpi-box">
              <dt className="kpi-lbl">Đang học</dt>
              <dd className="kpi-val text-[#f0b860]">{counts.inProgress}</dd>
              <p className="mt-1 text-[11px] text-[#99a8c6]">bài đang triển khai</p>
            </div>

            <div className="kpi-box">
              <dt className="kpi-lbl">Chưa học</dt>
              <dd className="kpi-val text-[#a2b0cc]">{counts.notStarted}</dd>
              <p className="mt-1 text-[11px] text-[#99a8c6]">bài chờ bắt đầu</p>
            </div>
          </dl>
        </section>

        <section className="space-y-2.5" aria-labelledby="subject-lessons">
          <div className="toolbar-bar py-2.5!">
            <div className="filter-group">
              <h2 id="subject-lessons" className="section-title-accent">
                Danh sách bài học
              </h2>
              <span className="badge badge-mono">{counts.all} bài</span>
            </div>

            {lessons.length > 0 && (
              <div className="filter-group">
                <input
                  type="search"
                  aria-label="Tìm bài học"
                  placeholder="Tìm bài học…"
                  value={query}
                  onChange={event => setQuery(event.target.value)}
                  className="w-full! sm:w-48!"
                />
                <div className="seg-tabs" role="group" aria-label="Lọc trạng thái bài học">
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

          {lessons.length === 0 ? (
            <div className="card flex flex-col items-start gap-3 py-6">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[4px] border border-[#64c5eb]/30 bg-[#64c5eb]/12 text-[#64c5eb]">
                  <BookOpen size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold text-[#f1f5fb]">Chưa có bài học nào trong môn này</p>
                  <p className="text-xs text-[#99a8c6]">
                    Thêm các bài học để theo dõi trạng thái, ghi chú tiến độ và xếp lịch ôn tập.
                  </p>
                </div>
              </div>
              {canWrite && <LearningEditor kind="bài học" path={`${apiPath}/lessons`} />}
            </div>
          ) : filteredLessons.length === 0 ? (
            <div className="card flex flex-wrap items-center justify-between gap-3 py-5">
              <p className="text-[13px] text-[#a2b0cc]">
                Không tìm thấy bài học nào phù hợp với bộ lọc hiện tại.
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
            <div className={`card table-card${compact ? ' compact' : ''}`}>
              <div className="table-wrap">
                <table className="d-table" aria-label="Danh sách bài học">
                  <thead>
                    <tr>
                      <th scope="col" className="w-24">Thứ tự</th>
                      <th scope="col">Bài học</th>
                      <th scope="col" className="w-40">Trạng thái</th>
                      <th scope="col">Ghi chú tiến độ</th>
                      <th scope="col" className="w-40 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLessons.map(lesson => (
                      <tr key={lesson.id}>
                        <td className="whitespace-nowrap">
                          <span className="badge badge-cyan badge-mono">#{lesson.position}</span>
                        </td>
                        <td className="min-w-52 max-w-md">
                          <Link
                            href={`${subjectPath}/lessons/${lesson.id}`}
                            className="wrap-break-word font-semibold text-[#f1f5fb] underline-offset-4 transition-colors hover:text-[#a6e3f7] hover:underline"
                          >
                            {lesson.title}
                          </Link>
                          {lesson.description && (
                            <p className="muted mt-0.5 line-clamp-2 text-xs">{lesson.description}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {canWrite ? (
                            <select
                              aria-label={`Trạng thái bài ${lesson.title}`}
                              value={lesson.status}
                              disabled={updatingLessonId === lesson.id}
                              onChange={event =>
                                void changeLessonStatus(lesson, event.target.value as LessonStatus)
                              }
                              className={`h-7 cursor-pointer rounded-[3px] border px-2 text-xs font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#64c5eb]/60 disabled:opacity-55 ${inlineStatusSelectClass[lesson.status]}`}
                            >
                              {lessonStatusSchema.options.map(status => (
                                <option key={status} value={status}>
                                  {lessonStatusLabels[status]}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <LessonStatusLabel status={lesson.status} />
                          )}
                        </td>
                        <td className="min-w-44 max-w-xs">
                          {lesson.progressNote ? (
                            <p className="line-clamp-2 whitespace-pre-wrap wrap-break-word text-xs text-[#a2b0cc]">
                              {lesson.progressNote}
                            </p>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Link
                              href={`${subjectPath}/lessons/${lesson.id}`}
                              className="row-action"
                              aria-label={`Mở bài ${lesson.title}`}
                            >
                              Chi tiết
                            </Link>
                            {canWrite && (
                              <LearningEditor
                                kind="bài học"
                                path={`/learning/lessons/${lesson.id}`}
                                item={lesson}
                                openInDialog
                                asRowAction
                                triggerLabel="Sửa"
                                triggerAriaLabel={`Sửa bài ${lesson.title}`}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>
                  {hasFilters
                    ? `Hiển thị ${filteredLessons.length} / ${lessons.length} bài học`
                    : `${lessons.length} bài học`}
                </span>
                <button
                  type="button"
                  className="table-density"
                  aria-pressed={compact}
                  onClick={() => setCompact(prev => !prev)}
                >
                  <Glyph name="menu" /> {compact ? 'Giãn dòng' : 'Thu gọn dòng'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </section>
  );
}
