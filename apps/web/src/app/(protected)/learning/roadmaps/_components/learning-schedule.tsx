'use client';

import type { LearningReviewResult, LearningScheduleDto } from '@jkp/contracts';
import { ArrowLeft, ArrowRight, CalendarDays, GripVertical, Settings2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type DragEvent, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { PathwayDialog, type PathwayAction } from './pathway-dialog';

type Session = LearningScheduleDto['sessions'][number];
const pageDays = 28;
const dayMs = 86_400_000;
const lessonDragType = 'application/x-jkp-lesson';
const weekdays = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

function shiftDate(date: string, days: number) {
  const time = new Date(date).getTime() + days * dayMs;
  return new Date(Math.max(Date.parse('0001-01-01'), Math.min(time, Date.parse('9999-12-31')))).toISOString().slice(0, 10);
}

const daysBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / dayMs;
const minDate = (a: string, b: string) => a < b ? a : b;
const maxDate = (a: string, b: string) => a > b ? a : b;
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
  const [menu, setMenu] = useState<{ session: Session; title: string; x: number; y: number; item: HTMLLIElement }>();
  const [focusDay, setFocusDay] = useState(() => schedule.sessions.find(item => !item.completed)?.date ?? schedule.today);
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
  const { settings, today, sessions } = schedule;
  const path = `${roadmapPath}/sessions`;
  const busy = saving || refreshing;
  const lessons = new Map(schedule.subjects.flatMap(subject => subject.lessons.map(lesson => [lesson.id, {
    title: lesson.title, subject: subject.title, href: `${roadmapPath}/subjects/${subject.id}/lessons/${lesson.id}`,
  }] as const)));
  const byDate = Map.groupBy(sessions, session => session.date);
  const anchor = settings.startDate ?? minDate(today, sessions[0]?.date ?? today);
  const first = minDate(today, minDate(anchor, sessions[0]?.date ?? anchor));
  const focused = maxDate(first, focusDay);
  const pageStart = shiftDate(first, Math.floor(daysBetween(first, focused) / pageDays) * pageDays);
  const pageEnd = shiftDate(pageStart, pageDays - 1);
  const dates = Array.from({ length: daysBetween(pageStart, pageEnd) + 1 }, (_, index) => shiftDate(pageStart, index));
  const search = query.trim().toLocaleLowerCase('vi');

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
      if (dateToShow) setFocusDay(dateToShow);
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
    if (action.mode === 'settings') {
      void save(`${roadmapPath}/schedule-settings`, 'PATCH', 'Đã lưu cài đặt lịch.', {
        startDate: data.get('startDate') || null,
      });
      return;
    }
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
    const lessonId = event.dataTransfer.getData(lessonDragType);
    if (!canWrite || !lessons.has(lessonId)) return;
    void save(path, 'POST', 'Đã xếp buổi học.', { lessonId, date });
  }

  function toggleCompletion(session: Session) {
    if (!session.completed) showAction({ mode: 'review', session });
    else void save(`${path}/${session.id}`, 'PATCH', 'Đã bỏ đánh dấu buổi học.', { completed: false });
  }

  return (
    <section className="workspace-panel space-y-4" aria-labelledby="roadmap-schedule" tabIndex={0}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="roadmap-schedule" className="text-xl font-semibold">Lịch học và ôn tập</h2>
          <p className="mt-1 text-sm text-slate-700">{sessions.filter(session => session.completed).length}/{sessions.length} buổi đã hoàn thành</p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={() => showAction({ mode: 'settings' })}>
              <Settings2 size={16} aria-hidden="true" /> Cài đặt lịch
            </Button>
          </div>
        )}
      </div>
      {!action && error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="text-sm font-medium text-teal-800">{notice}</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="order-2 min-w-0 space-y-3 lg:order-1">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className="px-2" aria-label="Bốn tuần trước" disabled={pageStart <= first}
              onClick={() => setFocusDay(shiftDate(pageStart, -pageDays))}><ArrowLeft size={18} aria-hidden="true" /></Button>
            <Button type="button" variant="outline" className="px-2" aria-label="Bốn tuần sau" disabled={pageEnd >= '9999-12-31'}
              onClick={() => setFocusDay(shiftDate(pageStart, pageDays))}><ArrowRight size={18} aria-hidden="true" /></Button>
            <Button type="button" variant="outline" onClick={() => setFocusDay(today)}>Hôm nay</Button>
            <label className="ml-auto flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
              Đến ngày
              <input className="form-input w-auto" type="date" min={first} max="9999-12-31" value={focused}
                onChange={event => { if (event.target.validity.valid && event.target.value) setFocusDay(event.target.value); }} />
            </label>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200" role="region" aria-label="Lưới lịch học theo ngày" tabIndex={0}>
            <div className="grid grid-cols-[repeat(7,minmax(7.75rem,1fr))] gap-px bg-slate-200">
              {dates.map(date => {
                const entries = byDate.get(date) ?? [];
                const done = entries.length > 0 && entries.every(entry => entry.completed);
                const day = daysBetween(anchor, date) + 1;
                const isToday = date === today;
                return (
                  <section key={date} aria-label={`Ngày ${fullDate(date)}`}
                    className={`min-h-44 min-w-0 ${dropTarget === date ? 'bg-teal-100' : done ? 'bg-teal-50/80' : 'bg-white'}`}
                    onDragOver={event => {
                      if (!canWrite || busy || !event.dataTransfer.types.includes(lessonDragType)) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'copy';
                      setDropTarget(date);
                    }}
                    onDragLeave={event => {
                      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(undefined);
                    }}
                    onDrop={event => { if (!busy) dropLesson(event, date); }}>
                    <header className={`flex items-center justify-between gap-1 border-b border-slate-200 px-2.5 py-2 ${isToday ? 'bg-teal-800 text-white' : 'bg-slate-50 text-slate-800'}`}>
                      <div className="min-w-0">
                        <time dateTime={date} className="block text-xs font-semibold">{weekdays[new Date(date).getUTCDay()]} {shortDate(date)}</time>
                        {day > 0 && <span className="text-[11px]">Ngày {day}</span>}
                      </div>
                      {entries.length > 0 && (
                        <span className="text-xs tabular-nums" aria-label={`${entries.length} buổi`}>
                          {entries.length} buổi
                        </span>
                      )}
                    </header>
                    <ul className="space-y-1.5 p-1.5">
                      {entries.map(session => {
                        const lesson = lessons.get(session.lessonId);
                        if (!lesson) return null;
                        const canOpenMenu = canWrite && !session.reviewedOn && !busy;
                        return (
                          <li key={session.id}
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
                            className={`space-y-1 rounded-lg border px-2 py-1.5 ${selectedLesson === session.lessonId
                              ? 'border-teal-700 bg-teal-100' : session.completed ? 'border-teal-200 bg-teal-50' : 'border-slate-200 bg-white'}`}>
                            <div className="flex items-start gap-1.5">
                              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-teal-800" checked={session.completed}
                                disabled={!canWrite || busy} aria-label={`${session.completed ? 'Bỏ hoàn thành' : 'Hoàn thành'} buổi ${lesson.title}`}
                                onChange={() => toggleCompletion(session)} />
                              <Link href={lesson.href} className="min-w-0 wrap-break-word text-xs font-semibold text-slate-900 hover:underline">{lesson.title}</Link>
                            </div>
                            <p className="text-[11px] text-slate-600">{session.automatic ? 'Ôn tự động' : lesson.subject}</p>
                            {session.reviewedOn && <p className="text-[11px] text-teal-800">
                              {session.reviewQuality}/5 · {shortDate(session.reviewedOn)}
                            </p>}
                            {canWrite && !session.reviewedOn && session.completed && (
                              <div className="flex flex-wrap gap-x-2 text-[11px]">
                                <button type="button" className="text-teal-800 underline" disabled={busy}
                                  onClick={() => showAction({ mode: 'review', session })}>Đánh giá</button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
        <aside className="order-1 space-y-3 rounded-xl border border-slate-200 bg-white p-3 lg:order-2" aria-label="Danh sách bài học">
          <h3 className="font-semibold">Danh sách bài học</h3>
          {lessons.size > 0 ? (
            <>
              <input aria-label="Tìm bài học" placeholder="Tìm bài học" className="form-input" value={query} onChange={event => setQuery(event.target.value)} />
              {canWrite && <p className="text-xs text-slate-600">Kéo thả bài vào ngày học để xếp lịch.</p>}
              <div className="max-h-56 space-y-4 overflow-auto lg:max-h-[60vh]">
                {schedule.subjects.map(subject => {
                  const matching = subject.lessons.filter(lesson => `${lesson.title} ${subject.title}`.toLocaleLowerCase('vi').includes(search));
                  if (!matching.length) return null;
                  return (
                    <section key={subject.id} className="space-y-1">
                      <h4 className="wrap-break-word text-xs font-semibold text-slate-600">{subject.title}</h4>
                      <ul className="space-y-1">
                        {matching.map(lesson => (
                          <li key={lesson.id}>
                            <button type="button" aria-pressed={selectedLesson === lesson.id} draggable={canWrite && !busy}
                              onDragStart={event => {
                                event.dataTransfer.setData(lessonDragType, lesson.id);
                                event.dataTransfer.effectAllowed = 'copy';
                              }} onDragEnd={() => setDropTarget(undefined)}
                              className="flex w-full items-start gap-1 rounded-md border border-slate-200 px-2 py-1.5 text-left text-sm font-medium hover:bg-teal-50 aria-pressed:border-teal-600 aria-pressed:bg-teal-100"
                              onClick={() => setSelectedLesson(selectedLesson === lesson.id ? undefined : lesson.id)}>
                              {canWrite && <GripVertical size={16} className="shrink-0 text-slate-500" aria-hidden="true" />}
                              <span className="min-w-0 wrap-break-word">{lesson.title}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>
            </>
          ) : <p className="text-sm text-slate-600">Thêm bài trong mục Môn học để xếp lịch.</p>}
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
