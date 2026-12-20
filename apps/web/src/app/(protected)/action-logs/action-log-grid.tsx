'use client';

import {
  actionLogSourceSchema,
  formatCalendarDateVn,
  type ActionLogDto,
  type ActionLogProjects,
  type ActionLogRegistration,
  type ActionLogUnlinkScope,
} from '@jkp/contracts';
import { ArrowUpRight, Crosshair, Pencil, Plus, Unlink } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { deletePlan, savePlan } from '@/lib/action-management';
import { apiMessage } from '@/lib/api';
import { ActionLogSource } from './action-log-source';
import { QuarterProjectSelect } from './quarter-project-select';

const defaultFields = [
  { id: 'title', label: 'Tiêu đề' },
  { id: 'content', label: 'Nội dung' },
  { id: 'source', label: 'Nguồn' },
  { id: 'note', label: 'Ghi chú' },
] as const;

const weekdayShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

type BuiltInField = (typeof defaultFields)[number]['id'];
type FieldRow = { id: string; label: string; builtIn?: BuiltInField };
type EditState = { date: string; field: FieldRow; original: string };
type QuarterProjectItem = ActionLogProjects['items'][number];

function enumerateDates(startIso: string, endIso: string): Array<{ iso: string; dayMonth: string; weekday: string; isWeekend: boolean }> {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));
  const dates: Array<{ iso: string; dayMonth: string; weekday: string; isWeekend: boolean }> = [];

  while (current <= end && dates.length < 150) {
    const iso = current.toISOString().slice(0, 10);
    const dow = current.getUTCDay();
    dates.push({
      iso,
      dayMonth: `${iso.slice(8, 10)}/${iso.slice(5, 7)}`,
      weekday: weekdayShort[dow],
      isWeekend: dow === 0 || dow === 6,
    });
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

export function ActionLogGrid({
  registration: initialRegistration,
  selectedProject,
  projects,
  initialLogs,
  today,
  canWrite,
}: {
  registration: ActionLogRegistration;
  selectedProject: QuarterProjectItem;
  projects: ActionLogProjects;
  initialLogs: ActionLogDto[];
  today: string;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [registration, setRegistration] = useState(initialRegistration);
  const [logsByDate, setLogsByDate] = useState<Map<string, ActionLogDto>>(() => {
    const map = new Map<string, ActionLogDto>();
    for (const log of initialLogs) {
      if (!map.has(log.logDate)) map.set(log.logDate, log);
    }
    return map;
  });
  const [edit, setEdit] = useState<EditState | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldLabel, setFieldLabel] = useState<string | null>(null);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  const saving = useRef(false);
  const requestRef = useRef<{ date: string; fieldId: string; value: string; id: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const todayColRef = useRef<HTMLTableCellElement>(null);

  const fields: FieldRow[] = useMemo(
    () => [...defaultFields.map(field => ({ ...field, builtIn: field.id })), ...registration.fields],
    [registration.fields],
  );
  const quarterDates = useMemo(
    () => enumerateDates(selectedProject.startDate, selectedProject.endDate),
    [selectedProject.startDate, selectedProject.endDate],
  );
  const hasTodayInQuarter = today >= selectedProject.startDate && today <= selectedProject.endDate;

  const lastQuarterInPlan = useMemo(() => {
    if (!selectedProject.planPeriodId) return selectedProject;
    const samePlan = projects.items.filter(item => item.planPeriodId === selectedProject.planPeriodId);
    return samePlan[samePlan.length - 1] ?? selectedProject;
  }, [projects.items, selectedProject]);

  function scrollToToday() {
    const container = scrollRef.current;
    const col = todayColRef.current;
    if (!container || !col) return;
    const targetLeft = Math.max(0, col.offsetLeft - 220);
    container.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }

  useEffect(() => {
    if (!hasTodayInQuarter) return;
    const container = scrollRef.current;
    const col = todayColRef.current;
    if (!container || !col) return;
    container.scrollLeft = Math.max(0, col.offsetLeft - 220);
  }, [hasTodayInQuarter, selectedProject.id]);

  function beginEdit(date: string, field: FieldRow, value: string) {
    if (!canWrite || saving.current || edit || date > today) return;
    setError('');
    setDraft(value);
    setEdit({ date, field, original: value });
  }

  async function commitEdit() {
    if (!edit || saving.current) return;
    const value = draft.trim();
    const existing = logsByDate.get(edit.date);
    if (value === edit.original || (!value && !existing)) {
      setEdit(null);
      return;
    }
    if (edit.field.builtIn === 'source' && value && !actionLogSourceSchema.safeParse(value).success) {
      setError('Nhập đường dẫn bắt đầu bằng https:// hoặc http://.');
      return;
    }

    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const { date, field } = edit;
      const patch = field.builtIn
        ? { [field.builtIn]: value }
        : { customCell: { fieldId: field.id, value } };

      let saved: ActionLogDto;
      if (existing) {
        saved = await savePlan<ActionLogDto>(`/action-logs/${existing.id}`, 'PATCH', patch);
      } else {
        if (
          requestRef.current?.date !== date
          || requestRef.current.fieldId !== field.id
          || requestRef.current.value !== value
        ) {
          requestRef.current = { date, fieldId: field.id, value, id: crypto.randomUUID() };
        }
        saved = await savePlan<ActionLogDto>('/action-logs', 'POST', {
          actionId: registration.actionId,
          quarterProjectId: selectedProject.id,
          logDate: date,
          clientRequestId: requestRef.current.id,
          ...patch,
        });
        requestRef.current = null;
      }

      setLogsByDate(previous => {
        const next = new Map(previous);
        next.set(saved.logDate, saved);
        return next;
      });
      setEdit(null);
    } catch (caught) {
      setError(apiMessage(caught));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function addField() {
    if (!fieldLabel?.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const field = await savePlan<{ id: string; label: string }>(
        `/action-logs/registrations/${registration.actionId}/fields`,
        'POST',
        { label: fieldLabel.trim() },
      );
      setRegistration(previous => ({ ...previous, fields: [...previous.fields, field] }));
      setFieldLabel(null);
      toast.success(`Đã thêm trường "${field.label}".`);
    } catch (caught) {
      setError(apiMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink(scope: ActionLogUnlinkScope) {
    if (unlinking) return;
    setUnlinking(true);
    setError('');
    try {
      const params = new URLSearchParams({
        quarterProjectId: selectedProject.id,
        scope,
      });
      await deletePlan(`/action-logs/registrations/${registration.actionId}?${params}`);
      setUnlinkOpen(false);
      toast.success(
        scope === 'CURRENT_QUARTER'
          ? `Đã ngắt liên kết "${registration.actionName}" khỏi ${selectedProject.quarterLabel}.`
          : `Đã ngắt liên kết "${registration.actionName}" từ ${selectedProject.quarterLabel} đến hết kế hoạch 3 năm.`,
      );
      router.push(`/action-logs?projectId=${selectedProject.id}`);
      router.refresh();
    } catch (caught) {
      const message = apiMessage(caught);
      setError(message);
      toast.error(message);
    } finally {
      setUnlinking(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <QuarterProjectSelect
            projects={projects}
            value={selectedProject.id}
            disabled={busy || edit !== null}
            onChange={nextId => router.push(`/action-logs?projectId=${nextId}&actionId=${registration.actionId}`)}
          />
          {hasTodayInQuarter && (
            <Button
              type="button"
              variant="outline"
              className="min-h-10 px-3 text-xs"
              onClick={scrollToToday}
            >
              <Crosshair size={14} aria-hidden="true" /> Hôm nay
            </Button>
          )}
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || edit !== null}
              className="min-h-10 px-3 text-xs"
              onClick={() => {
                setError('');
                setFieldLabel('');
              }}
            >
              <Plus size={15} aria-hidden="true" /> Thêm trường
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || edit !== null}
              onClick={() => {
                setError('');
                setUnlinkOpen(true);
              }}
              className="min-h-10 border-red-200 px-3 text-xs text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800"
            >
              <Unlink size={14} aria-hidden="true" /> Ngắt liên kết
            </Button>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {canWrite
            ? 'Nhấp đúp vào ô (từ hôm nay trở về trước) để nhập hoặc chỉnh sửa. Nhấn Enter để lưu.'
            : `${selectedProject.quarterLabel}: ${formatCalendarDateVn(selectedProject.startDate)} – ${formatCalendarDateVn(selectedProject.endDate)}`}
        </span>
        <span className="tabular-nums text-slate-500">
          {logsByDate.size}/{quarterDates.length} ngày có ghi chép
        </span>
      </div>

      {error && fieldLabel === null && !unlinkOpen && (
        <p role="alert" className="shrink-0 text-sm text-red-700">{error}</p>
      )}

      <div
        ref={scrollRef}
        className="workspace-panel rounded-xl border border-slate-200 bg-white"
        role="region"
        aria-label={`Action Log · ${registration.actionName} · ${selectedProject.quarterLabel}`}
        tabIndex={0}
      >
        <table className="w-max min-w-full border-separate border-spacing-0 text-left text-xs">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 top-0 z-30 w-44 min-w-44 border-b border-r border-teal-700 bg-teal-800 px-3 py-2 font-bold text-white"
              >
                Trường dữ liệu
              </th>
              {quarterDates.map(day => {
                const isToday = day.iso === today;
                const isFuture = day.iso > today;
                const log = logsByDate.get(day.iso);
                return (
                  <th
                    key={day.iso}
                    ref={isToday ? todayColRef : undefined}
                    scope="col"
                    className={`sticky top-0 z-20 w-44 min-w-44 border-b border-r border-slate-200 px-2.5 py-1.5 text-center font-semibold ${
                      isToday
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : isFuture
                          ? 'bg-slate-100/70 text-slate-400'
                          : day.isWeekend
                            ? 'bg-slate-100 text-slate-700'
                            : 'bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span>{day.weekday}</span>
                      <span className="tabular-nums">{day.dayMonth}</span>
                      {log && (
                        <Link
                          href={`/action-logs/${log.id}`}
                          prefetch={false}
                          title={`Mở chi tiết ngày ${formatCalendarDateVn(day.iso)}`}
                          aria-label={`Chi tiết log ngày ${formatCalendarDateVn(day.iso)}`}
                          className={`rounded p-0.5 ${isToday ? 'text-teal-100 hover:bg-teal-600' : 'text-teal-700 hover:bg-teal-50'}`}
                        >
                          <ArrowUpRight size={12} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {fields.map(field => (
              <tr key={field.id} className="hover:bg-teal-50/20">
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-2.5 align-top font-semibold text-slate-900"
                >
                  <span className="wrap-anywhere">{field.label}</span>
                </th>

                {quarterDates.map(day => {
                  const log = logsByDate.get(day.iso);
                  const value = (field.builtIn ? log?.[field.builtIn] : log?.customValues[field.id]) ?? '';
                  const isToday = day.iso === today;
                  const isFuture = day.iso > today;
                  const writable = canWrite && !isFuture;
                  const isEditing = edit !== null && edit.date === day.iso && edit.field.id === field.id;
                  const isSource = field.builtIn === 'source';

                  return (
                    <td
                      key={day.iso}
                      onDoubleClick={writable ? () => beginEdit(day.iso, field, value) : undefined}
                      title={
                        isFuture
                          ? 'Chưa đến ngày thực hiện'
                          : writable
                            ? 'Nhấp đúp để nhập hoặc sửa'
                            : undefined
                      }
                      className={`border-b border-r border-slate-200 px-2.5 py-2 align-top ${
                        isToday
                          ? 'bg-teal-50/40'
                          : isFuture
                            ? 'bg-slate-50/60 text-slate-400'
                            : day.isWeekend
                              ? 'bg-slate-50/40'
                              : 'bg-white'
                      } ${writable ? 'cursor-pointer hover:bg-teal-50/60' : ''}`}
                    >
                      {isEditing ? (
                        <textarea
                          autoFocus
                          rows={isSource || field.builtIn === 'title' ? 2 : 3}
                          readOnly={busy}
                          value={draft}
                          aria-label={`${field.label} ngày ${formatCalendarDateVn(day.iso)}`}
                          aria-invalid={Boolean(error)}
                          placeholder={isSource ? 'https://' : undefined}
                          onChange={event => setDraft(event.target.value)}
                          onBlur={() => void commitEdit()}
                          onKeyDown={event => {
                            if (event.nativeEvent.isComposing) return;
                            if (event.key === 'Escape' && !saving.current) {
                              event.preventDefault();
                              setEdit(null);
                              setError('');
                            }
                            if (event.key === 'Enter' && !event.shiftKey) {
                              event.preventDefault();
                              void commitEdit();
                            }
                          }}
                          className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs text-slate-900 outline-none ring-2 ring-teal-100"
                        />
                      ) : isSource && value ? (
                        <div className="flex items-start justify-between gap-1.5 break-all">
                          <ActionLogSource source={value} />
                          {writable && (
                            <button
                              type="button"
                              aria-label={`Sửa nguồn ngày ${day.dayMonth}`}
                              onClick={() => beginEdit(day.iso, field, value)}
                              className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil size={12} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ) : writable ? (
                        <button
                          type="button"
                          onKeyDown={event => {
                            if (event.key === 'Enter' || event.key === ' ' || event.key === 'F2') {
                              event.preventDefault();
                              beginEdit(day.iso, field, value);
                            }
                          }}
                          className="block min-h-6 w-full whitespace-pre-wrap text-left text-slate-800 wrap-anywhere"
                        >
                          {value || <span className="text-slate-300">—</span>}
                        </button>
                      ) : (
                        <span className="block min-h-6 whitespace-pre-wrap wrap-anywhere">
                          {value || <span className="text-slate-300">—</span>}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {fieldLabel !== null && (
        <WorkspaceDialog title="Thêm trường" size="md" onClose={() => { setFieldLabel(null); setError(''); }}>
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); void addField(); }}>
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Tên trường</span>
              <input
                className="form-input"
                autoFocus
                required
                maxLength={80}
                value={fieldLabel}
                onChange={event => setFieldLabel(event.target.value)}
              />
            </label>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="workspace-form-actions">
              <Button type="submit" disabled={busy || !fieldLabel.trim()}>
                {busy ? 'Đang thêm…' : 'Thêm trường'}
              </Button>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setFieldLabel(null)}>Hủy</Button>
            </div>
          </form>
        </WorkspaceDialog>
      )}

      {unlinkOpen && (
        <WorkspaceDialog
          title="Ngắt liên kết Action khỏi Action Log"
          size="md"
          onClose={() => !unlinking && setUnlinkOpen(false)}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-semibold text-slate-900">{registration.actionName}</p>
              <p className="mt-1 text-slate-600">
                Quý đang xem: <strong>{selectedProject.quarterLabel}</strong> ({formatCalendarDateVn(selectedProject.startDate)} – {formatCalendarDateVn(selectedProject.endDate)})
              </p>
            </div>

            <p className="text-xs text-slate-600">
              Chọn phạm vi ngắt liên kết cho Action này khỏi Action Log:
            </p>

            {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={unlinking}
                onClick={() => void handleUnlink('CURRENT_QUARTER')}
                className="justify-start border-amber-300 text-left text-amber-900 hover:bg-amber-50"
              >
                <Unlink size={15} aria-hidden="true" />
                Chỉ ngắt liên kết trong quý hiện tại ({selectedProject.quarterLabel})
              </Button>

              <Button
                type="button"
                disabled={unlinking}
                onClick={() => void handleUnlink('FROM_CURRENT_TO_END')}
                className="justify-start bg-red-700 text-left hover:bg-red-800"
              >
                <Unlink size={15} aria-hidden="true" />
                Ngắt liên kết từ {selectedProject.quarterLabel} đến quý cuối cùng ({lastQuarterInPlan.quarterLabel})
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={unlinking}
                onClick={() => setUnlinkOpen(false)}
                className="self-end"
              >
                Hủy
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </div>
  );
}
