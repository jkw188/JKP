'use client';

import { Glyph } from '@/components/ui/glyph';
import { TableCard } from '@/components/ui/table-card';
import { TablePagination } from '@/components/ui/table-pagination';
import { applicationDate } from '@jkp/contracts';
import {
  blockingScheduleIssueSchema, blockingWeekdays, type Block, type BlockingImportResult,
  type BlockingSchedule, type BlockingScheduleUpdate, type BlockingTime, type BlockingWeekday,
} from '@jkp/contracts';
import { Search, StickyNote, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type FocusEvent, type KeyboardEvent,
} from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, ApiError, apiMessage } from '@/lib/api';
import {
  blockCatalogPath, blockingDraftRowSchema, blockingImportPath, blockingSchedulePath, blockingWeekdayLabels,
  formatBlockingTime, scheduleRows, type BlockingDraftRow,
} from '@/lib/blocking';
import { BlockPicker } from './block-picker';

const rowsPerPage = 8;
const columns = [
  ['startMinute', 'Bắt đầu', '08:00'],
  ['endMinute', 'Kết thúc', '09:00'],
  ['blockCode', 'Khối', 'Mã khối'],
] as const;
type Field = (typeof columns)[number][0];
type NavigationTarget =
  | { kind: 'none' }
  | { kind: 'slot'; weekday: BlockingWeekday; position: number; field: Field }
  | { kind: 'last'; weekday: BlockingWeekday; field: Field }
  | { kind: 'add'; weekday: BlockingWeekday; field: Field };

const inputStyle = 'min-h-8 w-full min-w-0 scroll-mt-24 rounded-md border border-slate-200 bg-white px-1 py-1 text-xs outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 aria-invalid:border-red-500 aria-invalid:ring-2 aria-invalid:ring-red-200 aria-invalid:focus:border-red-600 aria-invalid:focus:ring-red-200';
const rowActionStyle = 'inline-grid size-6 shrink-0 place-items-center rounded text-slate-600 hover:bg-teal-50 hover:text-teal-800 focus-visible:outline-2 focus-visible:outline-teal-700 disabled:opacity-50';

const normalizeCode = (code: string) => code.trim().toUpperCase();
const slotHighlightKey = (weekday: BlockingWeekday, startMinute: string) => `${weekday}-${startMinute}`;

function sameSlots(left: BlockingTime[], right: BlockingTime[]) {
  return left.length === right.length && left.every((slot, index) => {
    const other = right[index];
    return slot.startMinute === other.startMinute && slot.endMinute === other.endMinute &&
      slot.blockId === other.blockId && (slot.note ?? '') === (other.note ?? '');
  });
}

function isRowBlank(row: BlockingDraftRow) {
  return !row.startMinute.trim() && !row.endMinute.trim() && !row.blockCode.trim();
}

export function BlockingSettings({ canWrite, initialWeekday, initialSlot }: {
  canWrite: boolean; initialWeekday?: BlockingWeekday; initialSlot?: number;
}) {
  const router = useRouter();
  const toast = useToast();
  const [schedule, setSchedule] = useState<BlockingSchedule>();
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [activeRow, setActiveRow] = useState<number>();
  const [selectedPage, setSelectedPage] = useState<number>();
  const [newRowIndex, setNewRowIndex] = useState<number>();
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setErrorState] = useState<string | ApiError>();
  const [stale, setStale] = useState(false);
  const setNotice = useCallback((message: string) => {
    if (message) toast.success(message);
  }, [toast]);
  const setErrorNotice = useCallback((next?: string | ApiError) => {
    setErrorState(next);
    if (next) toast.error(typeof next === 'string' ? next : next.message);
  }, [toast]);
  const [picker, setPicker] = useState<number>();
  const [noteRow, setNoteRow] = useState<number>();
  const [highlightedSlots, setHighlightedSlots] = useState<ReadonlySet<string>>(() => new Set());
  const [focusNonce, setFocusNonce] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const positioned = useRef(false);
  const pendingFocus = useRef<{ index: number; field: Field }>(undefined);
  const savingRef = useRef(false);
  const pendingTargetRef = useRef<NavigationTarget>(undefined);
  const modalOpenRef = useRef(false);
  const highlightTimer = useRef<number>(undefined);

  const storedByCode = useMemo(() => new Map(blocks.map(block => [block.code, block])), [blocks]);
  const { control, register, getValues, reset, setValue, setError, clearErrors, formState } = useForm<{
    rows: BlockingDraftRow[];
  }>({ defaultValues: { rows: [] } });
  const { fields, append, remove } = useFieldArray({ control, name: 'rows' });
  const disabled = busy || saving;

  useEffect(() => () => window.clearTimeout(highlightTimer.current), []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setBusy(true);
    setErrorNotice(undefined);
    try {
      const current = await api<BlockingSchedule>(blockingSchedulePath, { signal });
      const catalog = await api<Block[]>(blockCatalogPath, { signal });
      if (signal?.aborted) return;
      setSchedule(current);
      setBlocks(catalog);
      reset({ rows: scheduleRows(current, catalog) });
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      setStale(false);
    } catch (failure) {
      if (!signal?.aborted) setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [reset]);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  useEffect(() => {
    if (!schedule || initialWeekday === undefined || positioned.current) return;
    positioned.current = true;
    const target = table.current?.querySelector<HTMLElement>(`[data-slot="${initialWeekday}-${initialSlot}"]`)
      ?? table.current?.querySelector<HTMLElement>(`[data-day="${initialWeekday}"]`);
    target?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [schedule, initialWeekday, initialSlot]);

  const focusCell = useCallback((index: number, field: Field) => {
    const input = table.current?.querySelector<HTMLInputElement>(`[data-cell="${index}-${field}"]`);
    input?.focus();
    input?.select();
  }, []);

  useLayoutEffect(() => {
    if (activeRow === undefined || picker !== undefined || noteRow !== undefined || pendingFocus.current === undefined) return;
    const target = pendingFocus.current;
    pendingFocus.current = undefined;
    focusCell(target.index, target.field);
    modalOpenRef.current = false;
  }, [activeRow, fields.length, focusCell, focusNonce, picker, noteRow]);

  const applyTarget = useCallback((target: NavigationTarget, currentRows: BlockingDraftRow[]) => {
    if (target.kind === 'none') {
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      return;
    }
    const dayIndices = currentRows.flatMap((row, index) => row.weekday === target.weekday ? [index] : []);
    if (target.kind === 'add' || (target.kind === 'last' && dayIndices.length === 0)) {
      const nextIndex = currentRows.length;
      setSelectedPage(Math.floor(dayIndices.length / rowsPerPage) + 1);
      pendingFocus.current = { index: nextIndex, field: target.field };
      append({ weekday: target.weekday, startMinute: '', endMinute: '', blockCode: '', note: '' }, { shouldFocus: false });
      setNewRowIndex(nextIndex);
      setActiveRow(nextIndex);
      setFocusNonce(count => count + 1);
      setNotice('');
      return;
    }
    const nextIndex = target.kind === 'last'
      ? dayIndices[dayIndices.length - 1]
      : dayIndices[target.position] ?? dayIndices[dayIndices.length - 1];
    if (nextIndex === undefined) {
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      return;
    }
    pendingFocus.current = { index: nextIndex, field: target.field };
    setSelectedPage(Math.floor(dayIndices.indexOf(nextIndex) / rowsPerPage) + 1);
    setNewRowIndex(undefined);
    setActiveRow(nextIndex);
    setFocusNonce(count => count + 1);
    setNotice('');
  }, [append]);

  const cancelActiveRow = useCallback(() => {
    if (activeRow === undefined || !schedule) return;
    if (activeRow === newRowIndex) {
      remove(activeRow);
    } else {
      reset({ rows: scheduleRows(schedule, blocks) });
    }
    clearErrors();
    setErrorNotice(undefined);
    setNotice('');
    setActiveRow(undefined);
    setNewRowIndex(undefined);
  }, [activeRow, blocks, clearErrors, newRowIndex, remove, reset, schedule]);

  const commitActiveRow = useCallback(async (target: NavigationTarget): Promise<boolean> => {
    if (savingRef.current) {
      pendingTargetRef.current = target;
      return false;
    }
    if (!schedule || !canWrite || stale || busy) return false;
    if (activeRow === undefined) {
      applyTarget(target, getValues('rows'));
      return true;
    }

    const currentIndex = activeRow;
    const rows = getValues('rows');
    const currentRow = rows[currentIndex];
    if (!currentRow) {
      applyTarget(target, rows);
      return true;
    }

    if (currentIndex === newRowIndex && isRowBlank(currentRow)) {
      remove(currentIndex);
      clearErrors();
      setErrorNotice(undefined);
      applyTarget(target, rows.filter((_, index) => index !== currentIndex));
      return true;
    }

    clearErrors(`rows.${currentIndex}`);
    const parsed = blockingDraftRowSchema.safeParse(currentRow);
    const fieldErrors: Array<{ field: Field | 'note'; message: string }> = [];
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as Field | 'note' | undefined;
        if (!field) continue;
        fieldErrors.push({
          field,
          message: field === 'blockCode' && !currentRow.blockCode.trim()
            ? 'Nhập mã khối hoặc chọn trong danh mục.'
            : issue.message,
        });
      }
    } else if (!storedByCode.has(parsed.data.blockCode)) {
      fieldErrors.push({ field: 'blockCode', message: 'Mã khối không có trong danh mục.' });
    }

    const weekday = currentRow.weekday;
    const otherEntries: Array<{ slot: BlockingTime; index: number }> = [];
    if (parsed.success && fieldErrors.length === 0) {
      for (let index = 0; index < rows.length; index++) {
        if (index === currentIndex || rows[index].weekday !== weekday) continue;
        const otherParsed = blockingDraftRowSchema.safeParse(rows[index]);
        if (!otherParsed.success) continue;
        const block = storedByCode.get(otherParsed.data.blockCode);
        if (!block) continue;
        const { weekday: _otherDay, blockCode: _otherCode, ...slot } = otherParsed.data;
        otherEntries.push({ slot: { ...slot, blockId: block.id }, index });
        if (parsed.data.startMinute < slot.endMinute && slot.startMinute < parsed.data.endMinute) {
          fieldErrors.push({ field: 'startMinute', message: 'Khối này chồng giờ với khối khác.' });
          fieldErrors.push({ field: 'endMinute', message: 'Khối này chồng giờ với khối khác.' });
          break;
        }
      }
    }

    if (fieldErrors.length > 0) {
      const seen = new Set<string>();
      for (const item of fieldErrors) {
        if (seen.has(item.field)) continue;
        seen.add(item.field);
        setError(`rows.${currentIndex}.${item.field}`, { message: item.message });
      }
      setErrorNotice('Dữ liệu khung giờ chưa hợp lệ. Hãy sửa các ô viền đỏ hoặc nhấn Esc để hủy.');
      const firstInputField = fieldErrors.find(item => item.field !== 'note')?.field as Field | undefined ?? 'startMinute';
      requestAnimationFrame(() => focusCell(currentIndex, firstInputField));
      return false;
    }

    const parsedData = parsed.data!;
    const currentBlock = storedByCode.get(parsedData.blockCode)!;
    const { weekday: _day, blockCode: _code, ...currentSlotData } = parsedData;
    const nextEntries = [
      ...otherEntries,
      { slot: { ...currentSlotData, blockId: currentBlock.id }, index: currentIndex },
    ].sort((a, b) => a.slot.startMinute - b.slot.startMinute);
    const nextDaySlots = nextEntries.map(entry => entry.slot);
    const existingDay = schedule.days.find(day => day.weekday === weekday);
    if (!existingDay) return false;

    if (sameSlots(nextDaySlots, existingDay.slots)) {
      clearErrors();
      setErrorNotice(undefined);
      applyTarget(target, rows);
      return true;
    }

    savingRef.current = true;
    pendingTargetRef.current = target;
    setSaving(true);
    setNotice('');
    setErrorNotice(undefined);
    try {
      const saved = await api<BlockingScheduleUpdate>(blockingSchedulePath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          days: [{ weekday, revision: existingDay.revision, slots: nextDaySlots }],
        }),
      });
      const savedDays = new Map(saved.days.map(day => [day.weekday, day]));
      const nextSchedule: BlockingSchedule = {
        days: schedule.days.map(day => savedDays.get(day.weekday) ?? day),
      };
      const nextRows = scheduleRows(nextSchedule, blocks);
      setSchedule(nextSchedule);
      reset({ rows: nextRows });
      clearErrors();
      setNotice('Đã lưu lịch Blocking.');
      const nextTarget = pendingTargetRef.current ?? { kind: 'none' };
      pendingTargetRef.current = undefined;
      savingRef.current = false;
      setSaving(false);
      applyTarget(nextTarget, nextRows);
      router.refresh();
      return true;
    } catch (failure) {
      pendingTargetRef.current = undefined;
      savingRef.current = false;
      setSaving(false);
      setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
      if (failure instanceof ApiError) {
        if (failure.status === 409) setStale(true);
        const issues = z.array(blockingScheduleIssueSchema).safeParse(failure.issues);
        if (issues.success) {
          let firstField: Field | undefined;
          for (const issue of issues.data) {
            const mappedIndex = issue.weekday === weekday ? nextEntries[issue.index]?.index : undefined;
            const field = issue.field === 'blockId' ? 'blockCode' : issue.field;
            if (mappedIndex === currentIndex) {
              setError(`rows.${currentIndex}.${field}`, { message: issue.message });
              if (!firstField && field !== 'note') firstField = field;
            }
          }
          requestAnimationFrame(() => focusCell(currentIndex, firstField ?? 'startMinute'));
        }
      }
      return false;
    }
  }, [
    activeRow, applyTarget, blocks, busy, canWrite, clearErrors, focusCell,
    getValues, newRowIndex, remove, reset, router, schedule, setError, stale, storedByCode,
  ]);

  const deleteActiveRow = useCallback(async (index: number) => {
    if (!schedule || !canWrite || stale || disabled) return;
    if (index === newRowIndex) {
      remove(index);
      clearErrors();
      setErrorNotice(undefined);
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      return;
    }
    const rows = getValues('rows');
    const targetRow = rows[index];
    if (!targetRow) return;
    const weekday = targetRow.weekday;
    const existingDay = schedule.days.find(day => day.weekday === weekday);
    if (!existingDay) return;

    const remainingSlots: BlockingTime[] = [];
    for (let i = 0; i < rows.length; i++) {
      if (i === index || rows[i].weekday !== weekday) continue;
      const parsed = blockingDraftRowSchema.safeParse(rows[i]);
      if (!parsed.success) continue;
      const block = storedByCode.get(parsed.data.blockCode);
      if (!block) continue;
      const { weekday: _day, blockCode: _code, ...slot } = parsed.data;
      remainingSlots.push({ ...slot, blockId: block.id });
    }
    remainingSlots.sort((a, b) => a.startMinute - b.startMinute);

    savingRef.current = true;
    setSaving(true);
    setNotice('');
    setErrorNotice(undefined);
    try {
      const saved = await api<BlockingScheduleUpdate>(blockingSchedulePath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          days: [{ weekday, revision: existingDay.revision, slots: remainingSlots }],
        }),
      });
      const savedDays = new Map(saved.days.map(day => [day.weekday, day]));
      const nextSchedule: BlockingSchedule = {
        days: schedule.days.map(day => savedDays.get(day.weekday) ?? day),
      };
      setSchedule(nextSchedule);
      reset({ rows: scheduleRows(nextSchedule, blocks) });
      clearErrors();
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      setNotice('Đã xóa khung giờ.');
      router.refresh();
    } catch (failure) {
      setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
      if (failure instanceof ApiError && failure.status === 409) setStale(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [blocks, canWrite, clearErrors, disabled, getValues, newRowIndex, remove, reset, router, schedule, stale, storedByCode]);

  function openSlot(weekday: BlockingWeekday, position: number, field: Field = 'startMinute') {
    if (!canWrite || busy || !schedule || stale) return;
    void commitActiveRow({ kind: 'slot', weekday, position, field });
  }

  function addRow(weekday: BlockingWeekday, field: Field = 'startMinute') {
    if (!canWrite || busy || !schedule || stale) return;
    void commitActiveRow({ kind: 'add', weekday, field });
  }

  async function download() {
    if (!schedule) return;
    setBusy(true);
    setErrorNotice(undefined);
    try {
      const current = await api<BlockingSchedule>(blockingSchedulePath);
      const catalog = await api<Block[]>(blockCatalogPath);
      const { downloadBlockingWorkbook } = await import('@/lib/blocking-workbook');
      await downloadBlockingWorkbook(current, catalog);
      setBlocks(catalog);
      if (activeRow === undefined) {
        setSchedule(current);
        reset({ rows: scheduleRows(current, catalog) });
        setStale(false);
      }
    } catch (failure) {
      setErrorNotice(failure instanceof Error ? failure.message : 'Không thể tải mẫu Blocking.');
    } finally {
      setBusy(false);
    }
  }

  async function importFile(file?: File) {
    if (!file || !canWrite || !schedule) return;
    setBusy(true);
    setNotice('');
    setErrorNotice(undefined);
    try {
      const catalog = await api<Block[]>(blockCatalogPath);
      const { readBlockingWorkbook } = await import('@/lib/blocking-workbook');
      const draft = await readBlockingWorkbook(file, schedule, catalog);
      const importDays = schedule.days.map(({ weekday, revision }) => {
        const slots = draft.rows
          .filter(row => row.weekday === weekday)
          .map(row => {
            const parsed = blockingDraftRowSchema.parse(row);
            const { weekday: _day, ...slot } = parsed;
            return slot;
          })
          .sort((a, b) => a.startMinute - b.startMinute);
        return { weekday, revision, slots };
      });
      const saved = await api<BlockingImportResult>(blockingImportPath, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ blocks: draft.blocks, days: importDays }),
      });

      const previousKeys = new Set(
        schedule.days.flatMap(day =>
          day.slots.map(slot => `${day.weekday}-${slot.startMinute}-${slot.endMinute}-${slot.blockId}-${slot.note ?? ''}`),
        ),
      );
      const addedKeys = new Set(
        saved.schedule.days.flatMap(day =>
          day.slots
            .filter(slot => !previousKeys.has(`${day.weekday}-${slot.startMinute}-${slot.endMinute}-${slot.blockId}-${slot.note ?? ''}`))
            .map(slot => slotHighlightKey(day.weekday, formatBlockingTime(slot.startMinute))),
        ),
      );

      setSchedule(saved.schedule);
      setBlocks(saved.blocks);
      reset({ rows: scheduleRows(saved.schedule, saved.blocks) });
      clearErrors();
      setActiveRow(undefined);
      setNewRowIndex(undefined);
      setStale(false);

      window.clearTimeout(highlightTimer.current);
      setHighlightedSlots(addedKeys);
      if (addedKeys.size > 0) {
        highlightTimer.current = window.setTimeout(() => setHighlightedSlots(new Set()), 5000);
      }
      setNotice(
        addedKeys.size > 0
          ? `Đã nhập và lưu lịch Blocking từ Excel (${addedKeys.size} khung giờ mới/cập nhật).`
          : 'Đã nhập và lưu lịch Blocking từ Excel.',
      );
      router.refresh();
    } catch (failure) {
      setErrorNotice(failure instanceof ApiError ? failure : apiMessage(failure));
      if (failure instanceof ApiError && failure.status === 409 && failure.code === 'BLOCKING_STALE') setStale(true);
    } finally {
      setBusy(false);
    }
  }

  function openPicker(index: number) {
    modalOpenRef.current = true;
    setPicker(index);
  }

  function closePicker(block?: Pick<Block, 'code'>) {
    if (picker === undefined) return;
    const index = picker;
    if (block) {
      setValue(`rows.${index}.blockCode`, block.code, { shouldDirty: true, shouldTouch: true });
      clearErrors(`rows.${index}.blockCode`);
    }
    pendingFocus.current = { index, field: 'blockCode' };
    setFocusNonce(count => count + 1);
    setPicker(undefined);
  }

  function openNote(index: number) {
    if (activeRow === index) modalOpenRef.current = true;
    setNoteRow(index);
  }

  function closeNote() {
    if (activeRow !== undefined && noteRow === activeRow) {
      pendingFocus.current = { index: noteRow, field: 'blockCode' };
      setFocusNonce(count => count + 1);
    } else {
      modalOpenRef.current = false;
    }
    setNoteRow(undefined);
  }

  const grouped = blockingWeekdays.map(weekday => ({
    weekday, entries: fields.flatMap((row, index) => row.weekday === weekday ? [{ row, index }] : []),
  }));
  const rowCount = Math.max(1, ...grouped.map(day => day.entries.length));
  const matchingDay = grouped.find(day => day.weekday === initialWeekday);
  const initialPosition = initialSlot === undefined ? -1 : matchingDay?.entries.findIndex(
    ({ row }) => row.startMinute === formatBlockingTime(initialSlot),
  ) ?? -1;
  const pageCount = Math.ceil(rowCount / rowsPerPage);
  const page = Math.min(selectedPage ?? (initialPosition < 0 ? 1 : Math.floor(initialPosition / rowsPerPage) + 1), pageCount);
  const startRow = (page - 1) * rowsPerPage;
  const endRow = Math.min(startRow + rowsPerPage, rowCount);
  const activeWeekday = activeRow !== undefined ? fields[activeRow]?.weekday : undefined;

  function handleActiveRowBlur(event: FocusEvent<HTMLTableCellElement>, index: number) {
    if (activeRow !== index || modalOpenRef.current || picker !== undefined || noteRow !== undefined || savingRef.current) return;
    const related = event.relatedTarget as HTMLElement | null;
    if (related?.closest(`[data-active-row="${index}"]`)) return;
    void commitActiveRow({ kind: 'none' });
  }

  function onCellKey(event: KeyboardEvent<HTMLInputElement>, dayIndex: number, position: number, column: number) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      cancelActiveRow();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!disabled && !stale) void commitActiveRow({ kind: 'none' });
      return;
    }
    if (event.key === 'F4' && columns[column][0] === 'blockCode') {
      event.preventDefault();
      openPicker(grouped[dayIndex].entries[position].index);
      return;
    }
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const field = columns[column][0];
    if (move[0]) {
      const currentDay = grouped[dayIndex];
      const targetPosition = position + move[0];
      if (targetPosition >= 0 && targetPosition < currentDay.entries.length) {
        void commitActiveRow({ kind: 'slot', weekday: currentDay.weekday, position: targetPosition, field });
      } else if (move[0] > 0 && !event.repeat) {
        void commitActiveRow({ kind: 'add', weekday: currentDay.weekday, field });
      }
      return;
    }
    const adjacentField = columns[column + move[1]];
    if (adjacentField) {
      focusCell(grouped[dayIndex].entries[position].index, adjacentField[0]);
      return;
    }
    const adjacentDay = grouped[dayIndex + move[1]];
    if (!adjacentDay) return;
    const edgeField: Field = move[1] > 0 ? 'startMinute' : 'blockCode';
    if (adjacentDay.entries.length === 0) {
      if (!event.repeat) void commitActiveRow({ kind: 'add', weekday: adjacentDay.weekday, field: edgeField });
      return;
    }
    if (adjacentDay.entries[position]) {
      void commitActiveRow({ kind: 'slot', weekday: adjacentDay.weekday, position, field: edgeField });
      return;
    }
    void commitActiveRow({ kind: 'last', weekday: adjacentDay.weekday, field: edgeField });
  }

  const today = new Date(applicationDate()).getUTCDay() || 7;
  return (
    <section className="blocking-page workspace-page">
      <header className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Thiết lập Blocking</h1>
          <span className="text-[11.5px] text-[#abbcd8]">Lịch lặp hằng tuần Thứ Hai – Chủ nhật</span>
        </div>
      <div className="filter-group" role="group" aria-label="Công cụ Blocking">
        <Button type="button" variant="outline"
          disabled={!schedule || disabled} onClick={() => void download()}>
          <Glyph name="download" size={15} /> Tải mẫu Excel
        </Button>
        {canWrite && <>
          <input ref={fileInput} type="file" accept=".xlsx" hidden onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void importFile(file);
          }} />
          <Button type="button" variant="outline"
            disabled={!schedule || disabled || stale} onClick={() => fileInput.current?.click()}>
            <Glyph name="upload" size={15} /> Nhập Excel
          </Button>
        </>}
        {stale && <Button type="button" variant="outline" disabled={disabled} onClick={() => {
          if (activeRow === undefined || window.confirm('Tải lịch mới và bỏ thay đổi đang chỉnh sửa?')) void load();
        }}>Tải lịch mới</Button>}
        <ButtonLink href="/block-catalog">
          Danh mục khối
        </ButtonLink>
      </div>
      </header>
      {disabled && <p role="status" className="text-sm text-slate-600">Đang xử lý…</p>}
      {error && !schedule && <Button type="button" variant="outline" disabled={busy} onClick={() => void load()}>Thử lại</Button>}
      {canWrite && schedule && <p className="sr-only">
        Bấm đúp vào khung giờ để sửa, bấm đúp ngày trống hoặc nhấn ↓ ở dòng cuối để thêm. Chuyển sang khung giờ khác hoặc nhấn Enter để tự lưu, Esc để hủy.
      </p>}
      {schedule && <TableCard count={rowCount} pagination={<TablePagination start={startRow + 1} end={endRow}
        total={rowCount} page={page} pageCount={pageCount} pending={disabled || activeRow !== undefined}
        previous={page > 1 ? () => setSelectedPage(page - 1) : undefined}
        next={page < pageCount ? () => setSelectedPage(page + 1) : undefined} />}>
        <div className="table-wrap"
          role="region" aria-label="Dữ liệu Blocking" tabIndex={0}>
          <table ref={table} aria-label="Lịch Blocking cả tuần"
            className="d-table blocking-table min-w-[70rem] table-fixed">
            {blockingWeekdays.map(weekday => {
              const isDayActive = activeWeekday === weekday;
              return (
                <colgroup key={weekday}>
                  <col className={isDayActive ? 'w-14' : 'w-11'} />
                  <col className={isDayActive ? 'w-14' : 'w-11'} />
                  <col />
                </colgroup>
              );
            })}
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                {blockingWeekdays.map(weekday => (
                  <th key={weekday} data-day={weekday} scope="colgroup" colSpan={columns.length}
                    className={weekday === today ? 'today-col text-center' : 'text-center'}>
                    {blockingWeekdayLabels[weekday]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Array.from({ length: endRow - startRow }, (_, index) => startRow + index).map(position => (
                <tr key={position}>
                  {grouped.flatMap(({ weekday, entries }, dayIndex) => {
                    const entry = entries[position];
                    if (!entry) {
                      const canAdd = canWrite && !busy && !stale && entries.length === 0;
                      const keyboardTarget = canAdd && position === 0;
                      return [<td key={weekday} colSpan={columns.length}
                        data-empty-day={keyboardTarget ? weekday : undefined}
                        tabIndex={keyboardTarget ? 0 : undefined} aria-keyshortcuts={keyboardTarget ? 'Enter' : undefined}
                        aria-label={keyboardTarget ? `Thêm khung giờ ${blockingWeekdayLabels[weekday]}` : undefined}
                        className={`border-r border-slate-200 bg-slate-50/45 px-2 py-3 text-center text-xs text-slate-500 last:border-r-0
                          ${canAdd ? 'cursor-text hover:bg-teal-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700' : ''}`}
                        onDoubleClick={canAdd ? () => addRow(weekday) : undefined}
                        onKeyDown={keyboardTarget ? event => {
                          if (event.key !== 'Enter') return;
                          event.preventDefault();
                          if (!event.repeat) addRow(weekday);
                        } : undefined}>
                        {position === 0 ? 'Chưa có khung giờ' : null}
                      </td>];
                    }

                    const { row, index } = entry;
                    const isRowActive = activeRow === index;
                    const block = storedByCode.get(normalizeCode(row.blockCode));
                    const highlighted = initialWeekday === weekday && initialSlot !== undefined &&
                      row.startMinute === formatBlockingTime(initialSlot);
                    const importedHighlight = highlightedSlots.has(slotHighlightKey(weekday, row.startMinute));
                    const rowLabel = `${blockingWeekdayLabels[weekday]}, khối ${position + 1}`;
                    const rowErrors = formState.errors.rows?.[index];
                    if (!isRowActive) {
                      return [(
                        <td key={row.id} colSpan={columns.length}
                          data-slot={highlighted ? `${weekday}-${initialSlot}` : undefined}
                          className={`text-center ${today === weekday ? 'today-cell' : ''} ${highlighted || importedHighlight ? 'active-slot' : ''}`}
                          onDoubleClick={() => openSlot(weekday, position, 'startMinute')}>
                          <time>{row.startMinute} – {row.endMinute}</time>
                          <span className="badge badge-cyan badge-mono" title={block?.name}>{row.blockCode || '—'}</span>
                          {row.note && <button type="button" aria-label={`Xem ghi chú, ${rowLabel}`} className={rowActionStyle}
                            onClick={() => openNote(index)} onDoubleClick={event => event.stopPropagation()}>
                            <StickyNote size={14} aria-hidden="true" />
                          </button>}
                        </td>
                      )];
                    }
                    return columns.map(([field, label, placeholder], column) => {
                      const isBlock = field === 'blockCode';
                      const message = rowErrors?.[field]?.message;
                      const errorId = message ? `blocking-${row.id}-${field}-error` : undefined;
                      return <td key={`${row.id}-${field}`}
                        data-active-row={index}
                        data-slot={highlighted && column === 0 ? `${weekday}-${initialSlot}` : undefined}
                        className={`scroll-mt-24 border-r px-1 py-1.5 align-top transition-colors duration-500
                          ${isBlock ? 'border-slate-200 last:border-r-0' : 'border-slate-100'}
                          ${importedHighlight ? 'bg-emerald-100/85' : highlighted ? 'bg-teal-50' : ''}`}
                        onBlur={event => handleActiveRowBlur(event, index)}>
                        <>
                          <div className="flex min-w-0 items-center gap-0.5">
                            <input {...register(`rows.${index}.${field}`, {
                              onChange: () => {
                                clearErrors(`rows.${index}.${field}`);
                                if (field === 'startMinute' || field === 'endMinute') {
                                  clearErrors(`rows.${index}.startMinute`);
                                  clearErrors(`rows.${index}.endMinute`);
                                }
                              },
                            })}
                              data-cell={`${index}-${field}`} className={`${inputStyle} ${isBlock ? 'font-mono' : 'text-center tabular-nums'}`}
                              disabled={disabled} placeholder={placeholder} autoComplete="off" spellCheck={false}
                              autoCapitalize={isBlock ? 'characters' : 'off'}
                              aria-label={`${isBlock ? 'Mã khối' : label}, ${rowLabel}`}
                              aria-invalid={Boolean(message)} aria-describedby={errorId}
                              onKeyDown={event => onCellKey(event, dayIndex, position, column)} />
                            {isBlock && <button type="button" disabled={disabled} aria-haspopup="dialog"
                              aria-label={`Tìm khối cho ${blockingWeekdayLabels[weekday]}, dòng ${position + 1}`} title="Tìm khối"
                              className={rowActionStyle} onClick={() => openPicker(index)}>
                              <Search size={15} aria-hidden="true" />
                            </button>}
                          </div>
                          {message && <p id={errorId} role="alert" className="mt-1 wrap-anywhere text-xs text-red-700">{message}</p>}
                          {isBlock && <div className="mt-0.5 flex justify-end gap-0.5">
                            <button type="button" disabled={disabled} aria-haspopup="dialog"
                              aria-label={`Sửa ghi chú, ${rowLabel}`} title="Ghi chú"
                              className={rowActionStyle} onClick={() => openNote(index)}>
                              <StickyNote size={14} aria-hidden="true" />
                            </button>
                            <button type="button" disabled={disabled}
                              aria-label={`Xóa khung giờ ${position + 1}, ${blockingWeekdayLabels[weekday]}`} title="Xóa khung giờ"
                              className={`${rowActionStyle} hover:bg-red-50 hover:text-red-700`} onClick={() => void deleteActiveRow(index)}>
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>}
                          {isBlock && rowErrors?.note?.message && (
                            <p role="alert" className="wrap-anywhere text-xs text-red-700">{rowErrors.note.message}</p>
                          )}
                        </>
                      </td>;
                    });
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TableCard>}
      {noteRow !== undefined && <WorkspaceDialog title="Ghi chú khung giờ" size="md" onClose={closeNote}>
        {activeRow === noteRow ? (
          <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('note');
            if (typeof value === 'string') {
              setValue(`rows.${noteRow}.note`, value, { shouldDirty: true });
              clearErrors(`rows.${noteRow}.note`);
            }
            closeNote();
          }}>
            <textarea name="note" aria-label="Ghi chú" className="form-input" rows={4} autoFocus
              defaultValue={getValues(`rows.${noteRow}.note`)} />
            <div className="workspace-form-actions justify-end">
              <Button type="button" variant="outline" onClick={closeNote}>Hủy</Button>
              <Button type="submit">Áp dụng</Button>
            </div>
          </form>
        ) : <p className="whitespace-pre-wrap wrap-anywhere text-sm">{getValues(`rows.${noteRow}.note`)}</p>}
      </WorkspaceDialog>}
      {picker !== undefined && <BlockPicker blocks={blocks} selected={normalizeCode(getValues(`rows.${picker}.blockCode`))}
        onClose={() => closePicker()} onPick={closePicker} onCreate={block => {
          setBlocks(previous => [...previous, block].sort((a, b) => a.code.localeCompare(b.code)));
          closePicker(block);
        }} />}
    </section>
  );
}
