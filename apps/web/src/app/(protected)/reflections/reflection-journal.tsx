'use client';

import {
  calendarDateFormatter,
  calendarDateSchema,
  reflectionRatingLabels,
  type DailyReflection,
  type ReflectionActionLinkDto,
  type ReflectionActionLinkResponse,
  type ReflectionDay,
  type ReflectionWeekDto,
} from '@jkp/contracts';
import { ChevronLeft, ChevronRight, Link2, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ApiError, api, apiMessage } from '@/lib/api';
import { ReflectionActionLinkDialog } from './reflection-action-link-dialog';

const reflectionsPath = '/reflections';

const weekdayNames = [
  'Chủ nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
] as const;

function parseIsoDate(day: string) {
  return new Date(`${day}T00:00:00.000Z`);
}

function formatIsoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(day: string, delta: number) {
  const date = parseIsoDate(day);
  date.setUTCDate(date.getUTCDate() + delta);
  return formatIsoDate(date);
}

function mondayOfWeek(day: string) {
  const date = parseIsoDate(day);
  const dow = date.getUTCDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  date.setUTCDate(date.getUTCDate() + diff);
  return formatIsoDate(date);
}

function dayLabel(day: string) {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

function fullDayLabel(day: string) {
  const dow = parseIsoDate(day).getUTCDay();
  return `${weekdayNames[dow]}, ${dayLabel(day)}`;
}

function parseRatingInput(raw: string): { valid: boolean; value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (trimmed === '') return { valid: true, value: null };
  if (!/^[1-5]$/.test(trimmed)) {
    return { valid: false, value: null, error: 'Nhập 1 con số nguyên từ 1 đến 5.' };
  }
  return { valid: true, value: Number(trimmed) };
}

function ratingLabelText(rating: number | null) {
  if (rating === null) return null;
  const key = rating as keyof typeof reflectionRatingLabels;
  return reflectionRatingLabels[key] ?? null;
}

type DraftFrame = {
  key: string;
  isNew: boolean;
  entryDate: string;
  content: string;
  ratingText: string;
  revision: number;
  originalContent: string;
  originalRatingText: string;
};

function ErrorNotice({ error }: { error: unknown }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-red-700">
      <span>{apiMessage(error)}</span>
      {error instanceof ApiError && error.status === 401 && (
        <ButtonLink href="/login" variant="outline" className="min-h-8 px-3 py-1 text-xs">
          Đăng nhập lại
        </ButtonLink>
      )}
    </div>
  );
}

function ReflectionEditorCard({
  frame,
  today,
  existingByDate,
  onSaved,
  onCancel,
}: {
  frame: DraftFrame;
  today: string;
  existingByDate: Map<string, DailyReflection>;
  onSaved: (entry: DailyReflection) => void;
  onCancel: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const ratingRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);
  const cancelledRef = useRef(false);

  const [entryDate, setEntryDate] = useState(frame.entryDate);
  const [content, setContent] = useState(frame.content);
  const [ratingText, setRatingText] = useState(frame.ratingText);
  const [revision, setRevision] = useState(frame.revision);
  const [saving, setSaving] = useState(false);
  const [loadingDate, setLoadingDate] = useState(false);
  const [dateError, setDateError] = useState('');
  const [ratingError, setRatingError] = useState('');
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    contentRef.current?.focus();
    if (!frame.isNew && contentRef.current) {
      const len = contentRef.current.value.length;
      contentRef.current.setSelectionRange(len, len);
    }
  }, [frame.isNew]);

  async function handleDateChange(nextDate: string) {
    setEntryDate(nextDate);
    setDateError('');
    setSaveError('');
    if (!calendarDateSchema.safeParse(nextDate).success || nextDate > today) {
      setDateError('Chọn ngày hợp lệ, từ hôm nay trở về trước.');
      return;
    }
    const local = existingByDate.get(nextDate);
    if (local) {
      setRevision(local.revision);
      if (!content.trim() && local.content) setContent(local.content);
      if (!ratingText.trim() && local.rating !== null) setRatingText(String(local.rating));
      return;
    }
    setLoadingDate(true);
    try {
      const result = await api<ReflectionDay>(`${reflectionsPath}/${nextDate}`);
      setRevision(result.entry?.revision ?? 0);
      if (result.entry) {
        if (!content.trim() && result.entry.content) setContent(result.entry.content);
        if (!ratingText.trim() && result.entry.rating !== null) setRatingText(String(result.entry.rating));
      }
    } catch {
      setRevision(0);
    } finally {
      setLoadingDate(false);
    }
  }

  async function trySave(requireComplete: boolean) {
    if (savingRef.current || cancelledRef.current || loadingDate) return;

    setDateError('');
    setRatingError('');
    setSaveError('');

    if (!calendarDateSchema.safeParse(entryDate).success || entryDate > today) {
      setDateError('Chọn ngày hợp lệ, từ hôm nay trở về trước.');
      return;
    }

    const ratingParsed = parseRatingInput(ratingText);
    if (!ratingParsed.valid) {
      setRatingError(ratingParsed.error ?? 'Nhập số từ 1 đến 5.');
      return;
    }

    const trimmedContent = content.trim();
    if (requireComplete) {
      if (!trimmedContent || ratingParsed.value === null) {
        return;
      }
    } else if (!trimmedContent && ratingParsed.value === null) {
      setSaveError('Nhập nội dung nhật ký và điểm tự đánh giá (1–5).');
      return;
    }

    if (
      !frame.isNew &&
      trimmedContent === frame.originalContent.trim() &&
      ratingText.trim() === frame.originalRatingText.trim()
    ) {
      onCancel();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await api<DailyReflection>(`${reflectionsPath}/${entryDate}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: trimmedContent || null,
          rating: ratingParsed.value,
          revision,
        }),
      });
      toast.success(`Đã lưu nhật ký ngày ${dayLabel(saved.entryDate)}.`);
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          router.replace('/login');
          return;
        }
        if (err.status === 409) {
          try {
            const latest = await api<ReflectionDay>(`${reflectionsPath}/${entryDate}`);
            setRevision(latest.entry?.revision ?? 0);
            setSaveError('Nhật ký ngày này vừa được cập nhật ở nơi khác. Nhấn Enter hoặc Tab lại để lưu đè.');
          } catch {
            setSaveError(err.message);
          }
          return;
        }
        if (err.field === 'entryDate') {
          setDateError(err.message);
          return;
        }
        if (err.field === 'rating') {
          setRatingError(err.message);
          return;
        }
      }
      setSaveError(apiMessage(err));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleCancel() {
    cancelledRef.current = true;
    onCancel();
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      handleCancel();
    }
  }

  function handleTextareaKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void trySave(false);
    }
  }

  function handleRatingKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void trySave(false);
    } else if (event.key === 'Tab' && !event.shiftKey) {
      const ratingParsed = parseRatingInput(ratingText);
      const hasComplete = Boolean(content.trim()) && ratingParsed.valid && ratingParsed.value !== null;
      const isExistingDirty =
        !frame.isNew &&
        ratingParsed.valid &&
        Boolean(content.trim() || ratingParsed.value !== null);
      if (hasComplete || isExistingDirty) {
        event.preventDefault();
        void trySave(false);
      }
    }
  }

  function handleCardBlur(event: FocusEvent<HTMLDivElement>) {
    if (cancelledRef.current || savingRef.current) return;
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && cardRef.current?.contains(nextTarget)) return;
    const ratingParsed = parseRatingInput(ratingText);
    if (content.trim() && ratingParsed.valid && ratingParsed.value !== null) {
      void trySave(true);
    }
  }

  const parsedPreview = parseRatingInput(ratingText);
  const previewLabel = parsedPreview.valid ? ratingLabelText(parsedPreview.value) : null;

  return (
    <article
      ref={cardRef}
      onKeyDown={handleCardKeyDown}
      onBlur={handleCardBlur}
      className="space-y-3 rounded-xl border-2 border-teal-400 bg-teal-50/30 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {frame.isNew ? (
            <>
              <label htmlFor={`date-${frame.key}`} className="text-sm font-semibold text-slate-800">
                Ngày
              </label>
              <input
                id={`date-${frame.key}`}
                type="date"
                min="0001-01-01"
                max={today}
                value={entryDate}
                disabled={saving}
                onChange={e => void handleDateChange(e.target.value)}
                className="form-input h-9 w-auto py-1.5"
              />
              {loadingDate && <span className="text-xs text-slate-500">Đang kiểm tra…</span>}
            </>
          ) : (
            <h3 className="text-base font-semibold text-slate-900">{fullDayLabel(entryDate)}</h3>
          )}
        </div>
        <div className="flex items-center gap-2">
          {saving && <span className="text-xs font-medium text-teal-800">Đang tự lưu…</span>}
          <button
            type="button"
            disabled={saving}
            aria-label="Đóng khung nhập liệu"
            title="Hủy (Esc)"
            onMouseDown={e => e.preventDefault()}
            onClick={handleCancel}
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {dateError && <p role="alert" className="text-xs text-red-700">{dateError}</p>}

      <div>
        <label htmlFor={`content-${frame.key}`} className="mb-1.5 block text-sm font-semibold text-slate-800">
          Nội dung nhật ký
        </label>
        <textarea
          ref={contentRef}
          id={`content-${frame.key}`}
          rows={4}
          disabled={saving}
          placeholder="Ghi lại những điều đáng nhớ, cảm nhận hoặc bài học hôm nay…"
          value={content}
          onChange={e => {
            setContent(e.target.value);
            setSaveError('');
          }}
          onKeyDown={handleTextareaKeyDown}
          className="form-input resize-y bg-white"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label htmlFor={`rating-${frame.key}`} className="text-sm font-semibold text-slate-800">
            Điểm tự đánh giá (1–5)
          </label>
          <input
            ref={ratingRef}
            id={`rating-${frame.key}`}
            type="text"
            inputMode="numeric"
            maxLength={1}
            placeholder="1-5"
            disabled={saving}
            value={ratingText}
            onChange={e => {
              const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 1);
              setRatingText(raw);
              setRatingError('');
              setSaveError('');
            }}
            onKeyDown={handleRatingKeyDown}
            aria-invalid={!!ratingError}
            className="form-input h-9 w-16 bg-white py-1.5 text-center font-semibold tabular-nums"
          />
          {previewLabel && (
            <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-medium text-teal-900">
              {parsedPreview.value}/5 · {previewLabel}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500">
          Nhập nội dung &amp; điểm (1–5) rồi nhấn <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px]">Enter</kbd> hoặc <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px]">Tab</kbd> để tự lưu · <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 text-[11px]">Esc</kbd> hủy
        </p>
      </div>

      {ratingError && <p role="alert" className="text-xs text-red-700">{ratingError}</p>}
      {saveError && <p role="alert" className="text-xs text-red-700">{saveError}</p>}
    </article>
  );
}

export function ReflectionJournal({
  initialToday,
  timeZone,
  canWrite,
  canLinkActionPlan,
}: {
  initialToday: string;
  timeZone: string;
  canWrite: boolean;
  canLinkActionPlan: boolean;
}) {
  const toast = useToast();
  const [today, setToday] = useState(initialToday);
  const currentWeekStart = mondayOfWeek(today);
  const [weekStart, setWeekStart] = useState(currentWeekStart);
  const [weekData, setWeekData] = useState<ReflectionWeekDto | null>(null);
  const [weekError, setWeekError] = useState<unknown>(null);
  const [weekRequest, setWeekRequest] = useState(0);

  const [newFrames, setNewFrames] = useState<DraftFrame[]>([]);
  const [editingDate, setEditingDate] = useState<string | null>(null);
  const frameCounter = useRef(0);

  const [actionLink, setActionLink] = useState<ReflectionActionLinkDto | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);

  useEffect(() => {
    const formatToday = calendarDateFormatter(timeZone);
    const refreshToday = () => setToday(formatToday(new Date()));
    const timer = window.setInterval(refreshToday, 30_000);
    window.addEventListener('focus', refreshToday);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshToday);
    };
  }, [timeZone]);

  useEffect(() => {
    const controller = new AbortController();
    setWeekError(null);
    api<ReflectionWeekDto>(`${reflectionsPath}/week?weekStart=${encodeURIComponent(weekStart)}`, {
      signal: controller.signal,
    })
      .then(result => {
        if (!controller.signal.aborted) setWeekData(result);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setWeekError(error);
      });
    return () => controller.abort();
  }, [weekStart, weekRequest]);

  useEffect(() => {
    const controller = new AbortController();
    api<ReflectionActionLinkResponse>(`${reflectionsPath}/action-plan-link`, {
      signal: controller.signal,
    })
      .then(result => {
        if (!controller.signal.aborted) setActionLink(result.link);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => controller.abort();
  }, []);

  const items = weekData?.items ?? [];
  const existingByDate = new Map(items.map(item => [item.entryDate, item]));

  function pickDefaultDateForNewFrame(): string {
    const occupied = new Set([
      ...items.map(item => item.entryDate),
      ...newFrames.map(frame => frame.entryDate),
    ]);
    const weekEndCap = weekData
      ? (weekData.weekEnd < today ? weekData.weekEnd : today)
      : today;
    const start = weekData?.weekStart ?? weekStart;

    let candidate = weekEndCap;
    while (candidate >= start) {
      if (!occupied.has(candidate)) return candidate;
      candidate = addDays(candidate, -1);
    }
    return weekEndCap;
  }

  function addNewFrame() {
    if (!canWrite) return;
    frameCounter.current += 1;
    const defaultDate = pickDefaultDateForNewFrame();
    const existing = existingByDate.get(defaultDate);
    const frame: DraftFrame = {
      key: `new-${frameCounter.current}`,
      isNew: true,
      entryDate: defaultDate,
      content: existing?.content ?? '',
      ratingText: existing?.rating != null ? String(existing.rating) : '',
      revision: existing?.revision ?? 0,
      originalContent: existing?.content ?? '',
      originalRatingText: existing?.rating != null ? String(existing.rating) : '',
    };
    setNewFrames(prev => [frame, ...prev]);
  }

  function openEdit(entry: DailyReflection) {
    if (!canWrite) return;
    setEditingDate(entry.entryDate);
  }

  function handleSavedFromNewFrame(frameKey: string, saved: DailyReflection) {
    setNewFrames(prev => prev.filter(frame => frame.key !== frameKey));
    const savedWeekStart = mondayOfWeek(saved.entryDate);
    if (savedWeekStart !== weekStart) {
      setWeekStart(savedWeekStart);
    } else {
      setWeekData(prev => {
        if (!prev) return prev;
        const filtered = prev.items.filter(item => item.entryDate !== saved.entryDate);
        const nextItems = [saved, ...filtered].sort((a, b) => b.entryDate.localeCompare(a.entryDate));
        return { ...prev, items: nextItems };
      });
      setWeekRequest(v => v + 1);
    }
  }

  function handleSavedFromEdit(saved: DailyReflection) {
    setEditingDate(null);
    setWeekData(prev => {
      if (!prev) return prev;
      const nextItems = prev.items
        .map(item => (item.entryDate === saved.entryDate ? saved : item))
        .sort((a, b) => b.entryDate.localeCompare(a.entryDate));
      return { ...prev, items: nextItems };
    });
    setWeekRequest(v => v + 1);
  }

  function goToWeek(nextStart: string) {
    setEditingDate(null);
    setWeekStart(nextStart);
  }

  const isCurrentWeek = weekStart === currentWeekStart;

  return (
    <section className="workspace-page">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2" role="navigation" aria-label="Phân trang nhật ký theo tuần">
          <Button
            type="button"
            variant="outline"
            className="min-h-9 px-3 text-xs"
            disabled={!weekData}
            onClick={() => weekData && goToWeek(weekData.prevWeekStart)}
          >
            <ChevronLeft size={15} aria-hidden="true" /> Tuần trước
          </Button>
          <div className="flex flex-wrap items-center gap-2 px-1">
            <span className="text-sm font-semibold text-slate-900 tabular-nums">
              {weekData
                ? `Tuần ${dayLabel(weekData.weekStart)} – ${dayLabel(weekData.weekEnd)}`
                : `Tuần ${dayLabel(weekStart)}`}
            </span>
            {isCurrentWeek ? (
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                Tuần này
              </span>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-8 px-2.5 text-xs"
                onClick={() => goToWeek(currentWeekStart)}
              >
                Tuần này
              </Button>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            className="min-h-9 px-3 text-xs"
            disabled={!weekData?.nextWeekStart}
            onClick={() => weekData?.nextWeekStart && goToWeek(weekData.nextWeekStart)}
          >
            Tuần sau <ChevronRight size={15} aria-hidden="true" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canLinkActionPlan && (
            <Button
              type="button"
              variant="outline"
              className={actionLink ? 'min-h-9 border-teal-300 bg-teal-50/70 px-3 text-teal-900' : 'min-h-9 px-3'}
              onClick={() => setLinkDialogOpen(true)}
            >
              <Link2 size={15} aria-hidden="true" />
              {actionLink ? `Action Plan: ${actionLink.fieldName}` : 'Liên kết action plan'}
            </Button>
          )}
          {canWrite && (
            <Button type="button" className="min-h-9 px-3" onClick={addNewFrame}>
              <Plus size={16} aria-hidden="true" /> Thêm nhật ký
            </Button>
          )}
        </div>
      </div>

      {linkDialogOpen && (
        <ReflectionActionLinkDialog
          currentLink={actionLink}
          onLinked={link => {
            setActionLink(link);
            setLinkDialogOpen(false);
            toast.success(`Đã liên kết Nhật ký với lĩnh vực “${link.fieldName}” trong Action Plan.`);
          }}
          onUnlinked={() => {
            setActionLink(null);
            setLinkDialogOpen(false);
            toast.success('Đã gỡ liên kết Action Plan.');
          }}
          onClose={() => setLinkDialogOpen(false)}
        />
      )}

      <div
        className="workspace-panel space-y-3"
        role="region"
        aria-label="Danh sách nhật ký theo tuần"
        tabIndex={0}
      >
        {weekError !== null && (
          <div className="space-y-2 rounded-xl border border-red-200 bg-white p-4">
            <ErrorNotice error={weekError} />
            <Button
              type="button"
              variant="outline"
              className="min-h-9 px-3"
              onClick={() => setWeekRequest(v => v + 1)}
            >
              Thử lại
            </Button>
          </div>
        )}

        {newFrames.map(frame => (
          <ReflectionEditorCard
            key={frame.key}
            frame={frame}
            today={today}
            existingByDate={existingByDate}
            onSaved={saved => handleSavedFromNewFrame(frame.key, saved)}
            onCancel={() => setNewFrames(prev => prev.filter(item => item.key !== frame.key))}
          />
        ))}

        {!weekData && weekError === null && (
          <p role="status" className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Đang tải nhật ký tuần này…
          </p>
        )}

        {weekData && items.length === 0 && newFrames.length === 0 && (
          <div
            onDoubleClick={canWrite ? addNewFrame : undefined}
            className={`rounded-xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center text-sm text-slate-600 select-none ${
              canWrite ? 'cursor-pointer transition-colors hover:border-teal-400 hover:bg-teal-50/30' : ''
            }`}
          >
            <p className="font-medium text-slate-700">Tuần này chưa có nhật ký nào.</p>
            {canWrite && (
              <p className="mt-1 text-xs text-slate-500">
                Bấm “Thêm nhật ký” hoặc đúp chuột vào đây để bắt đầu viết nhật ký.
              </p>
            )}
          </div>
        )}

        {items.map(entry =>
          editingDate === entry.entryDate ? (
            <ReflectionEditorCard
              key={`edit-${entry.entryDate}-${entry.revision}`}
              frame={{
                key: `edit-${entry.entryDate}`,
                isNew: false,
                entryDate: entry.entryDate,
                content: entry.content ?? '',
                ratingText: entry.rating != null ? String(entry.rating) : '',
                revision: entry.revision,
                originalContent: entry.content ?? '',
                originalRatingText: entry.rating != null ? String(entry.rating) : '',
              }}
              today={today}
              existingByDate={existingByDate}
              onSaved={handleSavedFromEdit}
              onCancel={() => setEditingDate(null)}
            />
          ) : (
            <article
              key={entry.entryDate}
              onDoubleClick={canWrite ? () => openEdit(entry) : undefined}
              title={canWrite ? 'Đúp chuột để chỉnh sửa nhật ký' : undefined}
              className={`space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 transition-colors ${
                canWrite ? 'cursor-cell hover:border-teal-300 hover:bg-slate-50/60' : ''
              }`}
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <h3 className="text-base font-semibold text-slate-900">
                  <time dateTime={entry.entryDate}>{fullDayLabel(entry.entryDate)}</time>
                </h3>
                {entry.rating !== null ? (
                  <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-900 tabular-nums">
                    {entry.rating}/5{ratingLabelText(entry.rating) ? ` · ${ratingLabelText(entry.rating)}` : ''}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Chưa chấm điểm</span>
                )}
              </header>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">
                {entry.content || <span className="italic text-slate-400">Không có nội dung văn bản</span>}
              </p>
            </article>
          ),
        )}
      </div>
    </section>
  );
}
