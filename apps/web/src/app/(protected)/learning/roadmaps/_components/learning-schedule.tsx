'use client';

import type { LearningReviewResult, LearningScheduleDto } from '@jkp/contracts';
import { ArrowLeft, ArrowRight, CalendarDays, GripVertical, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type DragEvent, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { PathwayDialog, type PathwayAction } from './pathway-dialog';

type Session = LearningScheduleDto['sessions'][number];
type YearMonth = { year: number; month: number };
const lessonDragType = 'application/x-jkp-lesson';
const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN'];

function utcDate(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function parseMonth(date: string): YearMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) - 1 };
}

function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const total = Math.max(0, Math.min(9998 * 12 + 11, (year - 1) * 12 + month + delta));
  return { year: Math.floor(total / 12) + 1, month: total % 12 };
}

function monthGrid({ year, month }: YearMonth) {
  const first = utcDate(year, month, 1);
  const leading = (first.getUTCDay() + 6) % 7;
  const daysInMonth = utcDate(year, month + 1, 0).getUTCDate();
  const trailing = (7 - ((leading + daysInMonth) % 7)) % 7;
  const total = leading + daysInMonth + trailing;
  return Array.from({ length: total }, (_, index) => {
    const current = utcDate(year, month, 1 - leading + index);
    const inMonth = current.getUTCFullYear() === year && current.getUTCMonth() === month;
    const day = current.getUTCDate();
    return {
      date: current.toISOString().slice(0, 10),
      label: day === 1 || !inMonth ? `${day}/${current.getUTCMonth() + 1}` : String(day),
      inMonth,
    };
  });
}

const shortDate = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;
const fullDate = (date: string) => `${shortDate(date)}/${date.slice(0, 4)}`;

export function LearningSchedule({ roadmapPath, schedule, canWrite }: {
  roadmapPath: string;
  schedule: LearningScheduleDto;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [saving, setSaving] = useState(false);
  const [action, setAction] = useState<PathwayAction>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<LearningReviewResult>();
  const [query, setQuery] = useState('');
  const [selectedLesson, setSelectedLesson] = useState<string>();
  const [dropTarget, setDropTarget] = useState<string>();
  const [draggingLesson, setDraggingLesson] = useState<{ id: string; subjectId: string | null }>();
  const [subjectDropTarget, setSubjectDropTarget] = useState<string>();
  const [creatingLesson, setCreatingLesson] = useState(false);
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [menu, setMenu] = useState<{ session: Session; title: string; x: number; y: number; item: HTMLLIElement }>();
  const [viewMonth, setViewMonth] = useState<YearMonth>(() => parseMonth(schedule.sessions.find(item => !item.completed)?.date ?? schedule.today));
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector('button')?.focus({ preventScroll: true });
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenu(undefined);
    }
    function close() { setMenu(undefined); }
    window.addEventListener('pointerdown', closeOutside);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);
  const { today, sessions } = schedule;
  const path = `${roadmapPath}/sessions`;
  const busy = saving || refreshing;
  const lessons = new Map<string, { title: string; subject: string; href?: string; subjectId: string | null }>([
    ...schedule.unassignedLessons.map(lesson => [lesson.id, {
      title: lesson.title, subject: 'Chưa gán môn', subjectId: null,
    }] as const),
    ...schedule.subjects.flatMap(subject => subject.lessons.map(lesson => [lesson.id, {
      title: lesson.title, subject: subject.title, href: `${roadmapPath}/subjects/${subject.id}/lessons/${lesson.id}`, subjectId: subject.id,
    }] as const)),
  ]);
  const byDate = Map.groupBy(sessions, session => session.date);
  const cells = monthGrid(viewMonth);
  const weekRows = Math.max(1, Math.ceil(cells.length / 7));
  const monthInputValue = `${String(viewMonth.year).padStart(4, '0')}-${String(viewMonth.month + 1).padStart(2, '0')}`;
  const search = query.trim().toLocaleLowerCase('vi');
  const completedCount = sessions.filter(session => session.completed).length;

  function showAction(value?: PathwayAction) {
    setMenu(undefined);
    setError('');
    setNotice('');
    setPreview(undefined);
    setAction(value);
  }

  function showError(caught: unknown) {
    if (caught instanceof ApiError) {
      if (caught.status === 401) return router.replace('/login');
      if (caught.status === 403) return router.replace('/access-denied');
      if (caught.status === 404) startRefresh(() => router.refresh());
    }
    setError(apiMessage(caught));
  }

  async function save<T>(target: string, method: 'POST' | 'PATCH' | 'DELETE', message: string | ((result: T) => string),
    body?: object, dateToShow?: string) {
    if (busy) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const result = await api<T>(target, {
        method,
        ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      if (dateToShow) setViewMonth(parseMonth(dateToShow));
      setAction(undefined);
      setNotice(typeof message === 'string' ? message : message(result));
      startRefresh(() => router.refresh());
    } catch (caught) {
      showError(caught);
    } finally {
      setSaving(false);
    }
  }

  async function previewReview(form: HTMLFormElement) {
    if (action?.mode !== 'review' || busy || !form.reportValidity()) return;
    const data = new FormData(form);
    setSaving(true);
    setPreview(undefined);
    setError('');
    try {
      setPreview(await api<LearningReviewResult>(`${path}/${action.session.id}/review-preview`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quality: Number(data.get('quality')), reviewedOn: data.get('reviewedOn') }),
      }));
    } catch (caught) {
      showError(caught);
    } finally {
      setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action) return;
    const data = new FormData(event.currentTarget);
    const target = `${path}/${action.session.id}`;
    if (action.mode === 'remove') {
      void save(target, 'DELETE', 'Đã gỡ buổi học khỏi lịch.');
      return;
    }
    if (action.mode === 'move') {
      const date = String(data.get('date'));
      void save(target, 'PATCH', 'Đã đổi ngày học.', { date }, date);
      return;
    }
    const quality = Number(data.get('quality'));
    void save<LearningReviewResult>(`${target}/review`, 'POST', result => {
      if (!result.scheduledOn) return 'Đã lưu đánh giá.';
      const scheduled = fullDate(result.scheduledOn);
      const moved = result.scheduledOn !== result.dueOn ? ' Lịch đã dời tới ngày gần nhất chưa trùng bài này.' : '';
      const recap = quality < 4 && result.reviewedOn === today ? ' Nên thử nhớ lại bài thêm một lần hôm nay.' : '';
      return `Đã lưu đánh giá. Buổi ôn tiếp theo vào ${scheduled}.${moved}${recap}`;
    }, { quality, reviewedOn: data.get('reviewedOn') });
  }

  function dropLesson(event: DragEvent, date: string) {
    event.preventDefault();
    setDropTarget(undefined);
    setDraggingLesson(undefined);
    const lessonId = event.dataTransfer.getData(lessonDragType);
    if (!canWrite || !lessons.has(lessonId)) return;
    void save(path, 'POST', 'Đã xếp buổi học.', { lessonId, date });
  }

  function dropLessonToSubject(event: DragEvent, targetSubjectId: string | null) {
    event.preventDefault();
    setSubjectDropTarget(undefined);
    setDraggingLesson(undefined);
    const lessonId = event.dataTransfer.getData(lessonDragType);
    const current = lessons.get(lessonId);
    if (!canWrite || busy || !current || current.subjectId === targetSubjectId) return;
    const targetTitle = targetSubjectId ? schedule.subjects.find(item => item.id === targetSubjectId)?.title : null;
    void save(
      `/learning/lessons/${lessonId}`,
      'PATCH',
      targetTitle ? `Đã chuyển bài sang môn ${targetTitle}.` : 'Đã gỡ bài khỏi môn học.',
      { subjectId: targetSubjectId },
    );
  }

  async function createInlineLesson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = newLessonTitle.trim();
    if (!title || busy) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api(`${roadmapPath}/lessons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      setNewLessonTitle('');
      setCreatingLesson(false);
      setNotice('Đã thêm bài học mới.');
      startRefresh(() => router.refresh());
    } catch (caught) {
      showError(caught);
    } finally {
      setSaving(false);
    }
  }

  function toggleCompletion(session: Session) {
    if (!session.completed) showAction({ mode: 'review', session });
    else void save(`${path}/${session.id}`, 'PATCH', 'Đã bỏ đánh dấu buổi học.', { completed: false });
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-1.5 lg:overflow-hidden" aria-labelledby="roadmap-schedule" tabIndex={0}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 id="roadmap-schedule" className="sr-only">Lịch học và ôn tập</h2>
          <Button
            type="button"
            variant="outline"
            className="min-h-7 px-1.5 py-0.5"
            aria-label="Tháng trước"
            disabled={viewMonth.year <= 1 && viewMonth.month === 0}
            onClick={() => setViewMonth(current => shiftMonth(current, -1))}
          >
            <ArrowLeft size={15} aria-hidden="true" />
          </Button>
          <h3 className="min-w-28 text-center text-sm font-semibold text-slate-900">
            Tháng {viewMonth.month + 1}, {viewMonth.year}
          </h3>
          <Button
            type="button"
            variant="outline"
            className="min-h-7 px-1.5 py-0.5"
            aria-label="Tháng sau"
            disabled={viewMonth.year >= 9999 && viewMonth.month === 11}
            onClick={() => setViewMonth(current => shiftMonth(current, 1))}
          >
            <ArrowRight size={15} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-7 px-2.5 py-0.5 text-xs"
            onClick={() => setViewMonth(parseMonth(today))}
          >
            Hôm nay
          </Button>
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <span className="hidden sm:inline">Đến tháng</span>
            <input
              aria-label="Đến tháng"
              className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 outline-none focus:border-teal-700"
              type="month"
              min="0001-01"
              max="9999-12"
              value={monthInputValue}
              onChange={event => {
                if (event.target.validity.valid && /^\d{4}-\d{2}$/.test(event.target.value)) {
                  setViewMonth({ year: Number(event.target.value.slice(0, 4)), month: Number(event.target.value.slice(5, 7)) - 1 });
                }
              }}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {!action && error && <span role="alert" className="font-medium text-red-700">{error}</span>}
          {notice && <span role="status" className="font-medium text-teal-800">{notice}</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium tabular-nums text-slate-700">
            {completedCount}/{sessions.length} buổi hoàn thành
          </span>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-[minmax(0,1fr)_13.5rem]">
        <div
          className="order-2 flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:order-1"
          role="region"
          aria-label="Lưới lịch học theo tháng"
          tabIndex={0}
        >
          <div className="grid shrink-0 grid-cols-7 gap-px border-b border-slate-200 bg-slate-200">
            {weekdays.map(weekday => (
              <div key={weekday} className="bg-slate-100 px-1.5 py-1 text-center text-[11px] font-semibold text-slate-700">
                {weekday}
              </div>
            ))}
          </div>

          <div
            className="grid min-h-0 flex-1 grid-cols-7 gap-px bg-slate-200"
            style={{ gridTemplateRows: `repeat(${weekRows}, minmax(0, 1fr))` }}
          >
            {cells.map(({ date, label, inMonth }) => {
              const entries = byDate.get(date) ?? [];
              const done = entries.length > 0 && entries.every(entry => entry.completed);
              const isToday = date === today;
              return (
                <section
                  key={date}
                  aria-label={`Ngày ${fullDate(date)}`}
                  className={`flex min-h-20 min-w-0 flex-col overflow-hidden lg:min-h-0 ${
                    dropTarget === date
                      ? 'bg-teal-100'
                      : !inMonth
                        ? 'bg-slate-50/75 opacity-65'
                        : done
                          ? 'bg-teal-50/80'
                          : 'bg-white'
                  }`}
                  onDragOver={event => {
                    if (!canWrite || busy || !event.dataTransfer.types.includes(lessonDragType)) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'copy';
                    setDropTarget(date);
                  }}
                  onDragLeave={event => {
                    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(undefined);
                  }}
                  onDrop={event => { if (!busy) dropLesson(event, date); }}
                >
                  <header
                    className={`flex shrink-0 items-center justify-between gap-1 border-b border-slate-200 px-1.5 py-0.5 ${
                      isToday
                        ? 'bg-teal-800 text-white'
                        : inMonth
                          ? 'bg-slate-50 text-slate-800'
                          : 'bg-slate-100/70 text-slate-500'
                    }`}
                  >
                    <time dateTime={date} className="text-[11px] font-semibold leading-tight">{label}</time>
                    {entries.length > 0 && (
                      <span
                        className={`rounded px-1 text-[10px] font-semibold tabular-nums ${
                          isToday ? 'bg-teal-700 text-teal-50' : 'bg-slate-200/80 text-slate-700'
                        }`}
                        aria-label={`${entries.length} buổi`}
                      >
                        {entries.length}
                      </span>
                    )}
                  </header>
                  <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-1">
                    {entries.map(session => {
                      const lesson = lessons.get(session.lessonId);
                      if (!lesson) return null;
                      const canOpenMenu = canWrite && !session.reviewedOn && !busy;
                      return (
                        <li
                          key={session.id}
                          aria-haspopup={canOpenMenu ? 'menu' : undefined}
                          onContextMenu={event => {
                            if (!canOpenMenu) return;
                            event.preventDefault();
                            setMenu({ session, title: lesson.title, x: event.clientX, y: event.clientY, item: event.currentTarget });
                          }}
                          onKeyDown={event => {
                            if (!canOpenMenu) return;
                            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                              event.preventDefault();
                              const item = event.currentTarget;
                              const bounds = item.getBoundingClientRect();
                              setMenu({ session, title: lesson.title, x: bounds.left, y: bounds.bottom, item });
                            }
                          }}
                          className={`rounded border px-1.5 py-0.5 ${
                            selectedLesson === session.lessonId
                              ? 'border-teal-700 bg-teal-100'
                              : session.completed
                                ? 'border-teal-200 bg-teal-50'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-1">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-3.5 shrink-0 accent-teal-800"
                              checked={session.completed}
                              disabled={!canWrite || busy}
                              aria-label={`${session.completed ? 'Bỏ hoàn thành' : 'Hoàn thành'} buổi ${lesson.title}`}
                              onChange={() => toggleCompletion(session)}
                            />
                            <div className="min-w-0 flex-1">
                              {lesson.href ? (
                                <Link
                                  href={lesson.href}
                                  title={`${lesson.title} · ${session.automatic ? 'Ôn tự động' : lesson.subject}`}
                                  className="block truncate text-[11px] font-semibold leading-tight text-slate-900 hover:underline"
                                >
                                  {lesson.title}
                                </Link>
                              ) : (
                                <span
                                  title={`${lesson.title} · ${session.automatic ? 'Ôn tự động' : lesson.subject}`}
                                  className="block truncate text-[11px] font-semibold leading-tight text-slate-900"
                                >
                                  {lesson.title}
                                </span>
                              )}
                              <div className="flex items-center justify-between gap-1 text-[10px] leading-tight text-slate-500">
                                <span className="truncate">{session.automatic ? 'Ôn tự động' : lesson.subject}</span>
                                {session.reviewedOn ? (
                                  <span className="shrink-0 font-medium text-teal-800">{session.reviewQuality}/5</span>
                                ) : canWrite && session.completed ? (
                                  <button
                                    type="button"
                                    className="shrink-0 text-teal-800 underline"
                                    disabled={busy}
                                    onClick={() => showAction({ mode: 'review', session })}
                                  >
                                    Đánh giá
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>

        <aside
          className="order-1 flex min-h-0 flex-col gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white p-2.5 lg:order-2"
          aria-label="Danh sách bài học"
          onDoubleClick={() => {
            if (!canWrite || busy) return;
            setCreatingLesson(true);
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-1">
            <h3 className="text-xs font-semibold text-slate-900">Danh sách bài học</h3>
            {canWrite && (
              <span className="text-[10px] text-slate-400" title="Nhấp đúp để thêm bài mới, kéo vào lịch để xếp buổi">
                Đúp chuột thêm bài
              </span>
            )}
          </div>
          {(lessons.size > 0 || schedule.subjects.length > 0) && (
            <input
              aria-label="Tìm bài học"
              placeholder="Tìm bài học…"
              className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-teal-700"
              value={query}
              onDoubleClick={event => event.stopPropagation()}
              onChange={event => setQuery(event.target.value)}
            />
          )}
          {(() => {
            const matchingUnassigned = schedule.unassignedLessons.filter(lesson =>
              `${lesson.title} chưa thuộc môn học`.toLocaleLowerCase('vi').includes(search));
            const showUnassigned = creatingLesson || matchingUnassigned.length > 0
              || (draggingLesson !== undefined && draggingLesson.subjectId !== null);
            const canDropUnassigned = Boolean(canWrite && !busy && draggingLesson && draggingLesson.subjectId !== null);

            const renderLessonItem = (lesson: { id: string; title: string }, subjectId: string | null) => (
              <li key={lesson.id}>
                <button
                  type="button"
                  aria-pressed={selectedLesson === lesson.id}
                  draggable={canWrite && !busy}
                  onDoubleClick={event => event.stopPropagation()}
                  onDragStart={event => {
                    event.dataTransfer.setData(lessonDragType, lesson.id);
                    event.dataTransfer.effectAllowed = 'copyMove';
                    setDraggingLesson({ id: lesson.id, subjectId });
                  }}
                  onDragEnd={() => {
                    setDropTarget(undefined);
                    setSubjectDropTarget(undefined);
                    setDraggingLesson(undefined);
                  }}
                  className={`flex w-full items-start gap-1 rounded-md border border-slate-200 px-1.5 py-1 text-left text-xs font-medium hover:bg-teal-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-100 ${draggingLesson?.id === lesson.id ? 'opacity-50' : ''}`}
                  onClick={() => setSelectedLesson(selectedLesson === lesson.id ? undefined : lesson.id)}
                >
                  {canWrite && <GripVertical size={14} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />}
                  <span className="min-w-0 wrap-break-word leading-snug">{lesson.title}</span>
                </button>
              </li>
            );

            return (
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain">
                {showUnassigned && (
                  <section
                    aria-label="Chưa thuộc môn học"
                    className={`space-y-1 rounded-lg p-1 transition-colors ${subjectDropTarget === 'unassigned' ? 'border border-dashed border-teal-600 bg-teal-50/90' : 'border border-transparent'}`}
                    onDragOver={event => {
                      if (!canDropUnassigned || !event.dataTransfer.types.includes(lessonDragType)) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      setSubjectDropTarget('unassigned');
                    }}
                    onDragLeave={event => {
                      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                        setSubjectDropTarget(current => current === 'unassigned' ? undefined : current);
                      }
                    }}
                    onDrop={event => dropLessonToSubject(event, null)}
                  >
                    <h4 className="wrap-break-word text-[11px] font-semibold text-slate-600">Chưa thuộc môn học</h4>
                    {creatingLesson && (
                      <form onSubmit={createInlineLesson} onDoubleClick={event => event.stopPropagation()} className="space-y-1.5">
                        <input
                          autoFocus
                          aria-label="Tên bài học mới"
                          placeholder="Nhập tên bài học mới…"
                          className="form-input py-1 text-xs"
                          value={newLessonTitle}
                          disabled={busy}
                          onChange={event => setNewLessonTitle(event.target.value)}
                          onKeyDown={event => {
                            if (event.key === 'Escape') {
                              event.preventDefault();
                              setCreatingLesson(false);
                              setNewLessonTitle('');
                            }
                          }}
                        />
                        <div className="flex justify-end gap-1">
                          <Button type="button" variant="outline" className="min-h-6 px-2 py-0.5 text-[11px]" disabled={busy}
                            onClick={() => { setCreatingLesson(false); setNewLessonTitle(''); }}>Hủy</Button>
                          <Button type="submit" className="min-h-6 px-2 py-0.5 text-[11px]" disabled={busy || !newLessonTitle.trim()}>
                            {saving ? 'Đang lưu…' : 'Thêm'}
                          </Button>
                        </div>
                      </form>
                    )}
                    {matchingUnassigned.length > 0 ? (
                      <ul className="space-y-1">
                        {matchingUnassigned.map(lesson => renderLessonItem(lesson, null))}
                      </ul>
                    ) : !creatingLesson && (
                      <p className="px-1.5 py-0.5 text-[11px] text-slate-400">Thả bài vào đây để gỡ khỏi môn</p>
                    )}
                  </section>
                )}
                {schedule.subjects.map(subject => {
                  const matching = subject.lessons.filter(lesson => `${lesson.title} ${subject.title}`.toLocaleLowerCase('vi').includes(search));
                  const subjectMatches = !search || subject.title.toLocaleLowerCase('vi').includes(search);
                  if (!matching.length && !subjectMatches) return null;
                  const canDropHere = Boolean(canWrite && !busy && draggingLesson && draggingLesson.subjectId !== subject.id);
                  return (
                    <section
                      key={subject.id}
                      aria-label={`Môn học ${subject.title}`}
                      className={`space-y-1 rounded-lg p-1 transition-colors ${subjectDropTarget === subject.id ? 'border border-dashed border-teal-600 bg-teal-50/90' : 'border border-transparent'}`}
                      onDragOver={event => {
                        if (!canDropHere || !event.dataTransfer.types.includes(lessonDragType)) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setSubjectDropTarget(subject.id);
                      }}
                      onDragLeave={event => {
                        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                          setSubjectDropTarget(current => current === subject.id ? undefined : current);
                        }
                      }}
                      onDrop={event => dropLessonToSubject(event, subject.id)}
                    >
                      <h4 className="wrap-break-word text-[11px] font-semibold text-slate-600">{subject.title}</h4>
                      {matching.length > 0 ? (
                        <ul className="space-y-1">
                          {matching.map(lesson => renderLessonItem(lesson, subject.id))}
                        </ul>
                      ) : (
                        <p className="px-1.5 py-0.5 text-[11px] text-slate-400">
                          {canWrite ? 'Kéo bài vào đây' : 'Chưa có bài học'}
                        </p>
                      )}
                    </section>
                  );
                })}
                {!showUnassigned && schedule.subjects.length === 0 && (
                  <p className="text-xs text-slate-600">
                    {canWrite ? 'Nhấp đúp vào khung này để thêm bài học đầu tiên.' : 'Chưa có bài học nào.'}
                  </p>
                )}
              </div>
            );
          })()}
        </aside>
      </div>
      {menu && (
        <div ref={menuRef} role="menu" aria-label={`Thao tác cho buổi ${menu.title}`}
          className="fixed z-50 w-36 rounded-md border border-slate-200 bg-white p-1 shadow-lg"
          style={{ left: `clamp(0px, ${menu.x}px, calc(100vw - 9.5rem))`, top: `clamp(0px, ${menu.y}px, calc(100vh - 6rem))` }}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined); }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              menu.item.focus({ preventScroll: true });
              setMenu(undefined);
            } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              const items = event.currentTarget.querySelectorAll('button');
              (document.activeElement === items[0] ? items[1] : items[0])?.focus();
            }
          }}>
          <button type="button" role="menuitem" disabled={busy}
            onClick={() => showAction({ mode: 'move', session: menu.session })}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-slate-800 hover:bg-slate-100 focus:bg-slate-100 disabled:opacity-50">
            <CalendarDays size={15} aria-hidden="true" /> Đổi ngày
          </button>
          <button type="button" role="menuitem" disabled={busy}
            onClick={() => showAction({ mode: 'remove', session: menu.session })}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-red-700 hover:bg-red-50 focus:bg-red-50 disabled:opacity-50">
            <Trash2 size={15} aria-hidden="true" /> Gỡ
          </button>
        </div>
      )}
      {action && <PathwayDialog action={action} schedule={schedule} busy={busy} saving={saving} error={error}
        preview={preview} onPreview={previewReview} onReviewChange={() => setPreview(undefined)}
        lessonTitle={'session' in action ? lessons.get(action.session.lessonId)?.title : undefined}
        onSubmit={submit} onClose={() => showAction()} />}
    </section>
  );
}
