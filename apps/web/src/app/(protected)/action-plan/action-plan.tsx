'use client';

import {
  applicationDate,
  computeThreeYearEndDate,
  formatCalendarDateVn,
  type ActionDto,
  type ActionFieldDto,
  type ActionGoalDto,
  type ActionPlanDto,
  type ActionPlanImportResultDto,
  type Block,
  type PeriodType,
  type PlanScheduleDto,
} from '@jkp/contracts';
import {
  ArrowRightLeft,
  CalendarDays,
  CheckCircle2,
  Download,
  Eraser,
  FileText,
  GripVertical,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Unlink,
  Upload,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import {
  deletePlan,
  getFieldColor,
  periodColumnHeaders,
  periodColumnOrder,
  savePlan,
} from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';
import { matchesSearch } from '@/lib/search';
import { BlockMultiPickerDialog } from './block-multi-picker';
import { RegisterActionLogDialog } from './register-action-log-dialog';

type InlineEdit =
  | { kind: 'field'; fieldId: string }
  | { kind: 'new-field' }
  | { kind: 'goal'; goalId: string; fieldId: string }
  | { kind: 'new-goal'; fieldId: string }
  | { kind: 'action-name'; actionId: string }
  | { kind: 'new-action'; fieldId: string }
  | { kind: 'target'; actionId: string; periodType: PeriodType }
  | { kind: 'note'; actionId: string };

type ContextMenuTarget =
  | { kind: 'field'; field: ActionFieldDto }
  | { kind: 'goal'; field: ActionFieldDto; goal: ActionGoalDto | null }
  | {
    kind: 'action-cell';
    field: ActionFieldDto;
    action: ActionDto;
    cell: 'name' | 'note' | 'block' | PeriodType;
  }
  | { kind: 'empty-action'; field: ActionFieldDto };

interface ContextMenuState {
  x: number;
  y: number;
  target: ContextMenuTarget;
}

type ConfirmDeleteState =
  | { kind: 'field'; field: ActionFieldDto }
  | { kind: 'goal'; goal: ActionGoalDto }
  | { kind: 'action'; action: ActionDto };

interface GoalDropPrompt {
  goal: ActionGoalDto;
  sourceField: ActionFieldDto;
  targetField: ActionFieldDto;
}

interface FieldRowGroup {
  field: ActionFieldDto;
  colorIndex: number;
  goals: ActionGoalDto[];
  actions: ActionDto[];
  totalRows: number;
}

function upsertByName<T extends { id: string; name: string }>(items: T[], saved: T) {
  return [...items.filter(item => item.id !== saved.id), saved]
    .sort((first, second) => first.name.localeCompare(second.name, 'vi'));
}

export function ActionPlan({
  initialPlan,
  initialSchedule,
  initialBlocks,
  canWrite,
  canWriteBlocks,
  canReadLogs,
  canWriteLogs,
  logActionIds,
}: {
  initialPlan: ActionPlanDto;
  initialSchedule: PlanScheduleDto;
  initialBlocks: Block[];
  canWrite: boolean;
  canWriteBlocks: boolean;
  canReadLogs: boolean;
  canWriteLogs: boolean;
  logActionIds: string[];
}) {
  const router = useRouter();
  const toast = useToast();

  const [plan, setPlan] = useState(initialPlan);
  const [schedule, setSchedule] = useState(initialSchedule);
  const [blocks, setBlocks] = useState<Block[]>(initialBlocks);
  const [startDateDraft, setStartDateDraft] = useState(initialSchedule.startDate ?? applicationDate());
  const [confirmingSchedule, setConfirmingSchedule] = useState(false);
  const [newScheduleStart, setNewScheduleStart] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [busyImport, setBusyImport] = useState(false);
  const [busyDownload, setBusyDownload] = useState(false);

  const [inlineEdit, setInlineEdit] = useState<InlineEdit | null>(null);
  const [draftText, setDraftText] = useState('');
  const [savingInline, setSavingInline] = useState(false);

  const [blockPickerAction, setBlockPickerAction] = useState<ActionDto | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [registeringAction, setRegisteringAction] = useState<ActionDto | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [earlyActionPrompt, setEarlyActionPrompt] = useState<{ mode: 'complete' | 'undo'; action: ActionDto } | null>(null);
  const [savingEarlyAction, setSavingEarlyAction] = useState(false);

  const [draggingGoal, setDraggingGoal] = useState<{ goalId: string; sourceFieldId: string } | null>(null);
  const [dragOverFieldId, setDragOverFieldId] = useState<string | null>(null);
  const [goalDropPrompt, setGoalDropPrompt] = useState<GoalDropPrompt | null>(null);
  const [savingGoalAssign, setSavingGoalAssign] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const committingRef = useRef(false);

  const previewEndDate = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateDraft)) return null;
    try {
      return computeThreeYearEndDate(startDateDraft);
    } catch {
      return null;
    }
  }, [startDateDraft]);

  const scheduleChanged = Boolean(startDateDraft && startDateDraft !== schedule.startDate);
  const hasSchedule = Boolean(schedule.startDate);

  useEffect(() => {
    if (!contextMenu) return;
    function close(event: globalThis.MouseEvent) {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        setContextMenu(null);
      }
    }
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setContextMenu(null);
    }
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const groups = useMemo<FieldRowGroup[]>(() => {
    const query = searchQuery.trim();
    const fieldIndexById = new Map(plan.fields.map((field, index) => [field.id, index]));

    return plan.fields
      .filter(field => !selectedFieldId || field.id === selectedFieldId)
      .flatMap(field => {
        const fieldGoals = plan.goals.filter(goal => goal.fieldIds.includes(field.id));
        const fieldActions = plan.actions.filter(action => action.fieldId === field.id);

        let goals = fieldGoals;
        let actions = fieldActions;

        if (query) {
          const fieldMatches = matchesSearch(field.name, query);
          const matchingGoals = fieldGoals.filter(goal => matchesSearch(`${field.name} ${goal.name}`, query));
          const matchingActions = fieldActions.filter(action => {
            const haystack = [
              field.name,
              action.name,
              action.blockLabel ?? '',
              ...action.blocks.map(block => `${block.code} ${block.name}`),
              action.note ?? '',
              ...Object.values(action.targets).filter((value): value is string => Boolean(value)),
            ].join(' ');
            return matchesSearch(haystack, query);
          });

          if (!fieldMatches && matchingGoals.length === 0 && matchingActions.length === 0) {
            return [];
          }

          goals = fieldMatches || (matchingGoals.length === 0 && matchingActions.length > 0)
            ? fieldGoals
            : matchingGoals;
          actions = fieldMatches || (matchingActions.length === 0 && matchingGoals.length > 0)
            ? fieldActions
            : matchingActions;
        }

        const addingActionHere = inlineEdit?.kind === 'new-action'
          && inlineEdit.fieldId === field.id
          && actions.length > 0;
        const totalRows = Math.max(actions.length, 1) + (addingActionHere ? 1 : 0);

        return [{
          field,
          colorIndex: fieldIndexById.get(field.id) ?? 0,
          goals,
          actions,
          totalRows,
        }];
      });
  }, [plan, searchQuery, selectedFieldId, inlineEdit]);

  function handleAuthFailure(error: unknown) {
    if (error instanceof ApiError && error.status === 401) {
      router.replace('/login');
      return true;
    }
    return false;
  }

  async function linkActionLog(action: ActionDto) {
    setContextMenu(null);
    try {
      await savePlan(`/action-logs/registrations/${action.id}`, 'PUT', {});
      router.push(`/action-logs?actionId=${action.id}`);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'QUARTER_PROJECT_REQUIRED') {
        setRegisteringAction(action);
      } else if (!handleAuthFailure(error)) {
        toast.error(apiMessage(error));
      }
    }
  }

  async function applyScheduleStartDate(createNew = false) {
    const startDate = createNew ? newScheduleStart : startDateDraft;
    if (!startDate || !canWrite) return;
    setSavingSchedule(true);
    try {
      const updated = await savePlan<PlanScheduleDto>('/plan-periods/schedule', createNew ? 'POST' : 'PUT', { startDate });
      setSchedule(updated);
      setStartDateDraft(updated.startDate ?? startDate);
      setConfirmingSchedule(false);
      setNewScheduleStart(null);
      toast.success(
        `Đã lưu kế hoạch 3 năm từ ${formatCalendarDateVn(startDate)} đến ${formatCalendarDateVn(computeThreeYearEndDate(startDate))}.`,
      );
      router.refresh();
    } catch (error) {
      setConfirmingSchedule(false);
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    } finally {
      setSavingSchedule(false);
    }
  }

  function requestScheduleSave() {
    if (!startDateDraft || !previewEndDate) {
      toast.error('Chọn ngày bắt đầu hợp lệ.');
      return;
    }
    if (schedule.startDate && schedule.startDate !== startDateDraft) {
      setConfirmingSchedule(true);
      return;
    }
    void applyScheduleStartDate();
  }

  async function handleDownloadExcel() {
    setBusyDownload(true);
    try {
      const { downloadActionPlanWorkbook } = await import('@/lib/action-plan-workbook');
      await downloadActionPlanWorkbook(plan);
      toast.success('Đã tải tệp Excel Action Plan.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể tải tệp Excel.');
    } finally {
      setBusyDownload(false);
    }
  }

  async function handleImportExcel(file?: File) {
    if (!file || !canWrite) return;
    setBusyImport(true);
    try {
      const { readActionPlanWorkbook } = await import('@/lib/action-plan-workbook');
      const items = await readActionPlanWorkbook(file);
      const result = await savePlan<ActionPlanImportResultDto>('/action-plan/import', 'POST', { items });
      setPlan(result.plan);
      const { fieldsCreated, goalsCreated, actionsCreated, actionsUpdated } = result.summary;
      toast.success(
        `Import thành công: +${fieldsCreated} lĩnh vực, +${goalsCreated} mục tiêu, +${actionsCreated} Action mới, cập nhật ${actionsUpdated} Action.`,
      );
      router.refresh();
    } catch (error) {
      if (!handleAuthFailure(error)) {
        toast.error(error instanceof Error ? error.message : apiMessage(error));
      }
    } finally {
      setBusyImport(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function startInline(next: InlineEdit, initialValue: string) {
    if (!canWrite) return;
    setContextMenu(null);
    committingRef.current = false;
    setInlineEdit(next);
    setDraftText(initialValue);
  }

  function cancelInline() {
    committingRef.current = false;
    setInlineEdit(null);
    setDraftText('');
  }

  async function commitInline() {
    if (!inlineEdit || savingInline || committingRef.current) return;
    committingRef.current = true;
    const trimmed = draftText.trim();
    const current = inlineEdit;

    if (current.kind === 'new-field') {
      if (!trimmed) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const created = await savePlan<ActionFieldDto>('/action-plan/fields', 'POST', { name: trimmed });
        setPlan(prev => ({ ...prev, fields: upsertByName(prev.fields, created) }));
        toast.success(`Đã thêm lĩnh vực "${created.name}".`);
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'field') {
      const existing = plan.fields.find(f => f.id === current.fieldId);
      if (!trimmed || trimmed === existing?.name) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const updated = await savePlan<ActionFieldDto>(`/action-plan/fields/${current.fieldId}`, 'PATCH', { name: trimmed });
        setPlan(prev => ({ ...prev, fields: upsertByName(prev.fields, updated) }));
        toast.success(`Đã cập nhật lĩnh vực "${updated.name}".`);
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'new-goal') {
      if (!trimmed) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const created = await savePlan<ActionGoalDto>('/action-plan/goals', 'POST', {
          fieldIds: [current.fieldId],
          name: trimmed,
        });
        setPlan(prev => ({
          ...prev,
          goals: upsertByName(prev.goals, created),
        }));
        toast.success('Đã thêm mục tiêu mới.');
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'goal') {
      const existing = plan.goals.find(g => g.id === current.goalId);
      if (!trimmed || trimmed === existing?.name) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const updated = await savePlan<ActionGoalDto>(`/action-plan/goals/${current.goalId}`, 'PATCH', { name: trimmed });
        setPlan(prev => ({ ...prev, goals: upsertByName(prev.goals, updated) }));
        toast.success('Đã cập nhật mục tiêu.');
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'new-action') {
      if (!trimmed) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const created = await savePlan<ActionDto>('/action-plan/actions', 'POST', {
          fieldId: current.fieldId,
          name: trimmed,
        });
        setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, created) }));
        toast.success(`Đã thêm Action "${created.name}".`);
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'action-name') {
      const existing = plan.actions.find(a => a.id === current.actionId);
      if (!trimmed || trimmed === existing?.name) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const updated = await savePlan<ActionDto>(`/action-plan/actions/${current.actionId}`, 'PATCH', { name: trimmed });
        setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
        toast.success(`Đã cập nhật Action "${updated.name}".`);
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'target') {
      const existing = plan.actions.find(a => a.id === current.actionId);
      const nextVal = trimmed || null;
      if ((existing?.targets[current.periodType] ?? null) === nextVal) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const updated = await savePlan<ActionDto>(`/action-plan/actions/${current.actionId}`, 'PATCH', {
          targets: { [current.periodType]: nextVal },
        });
        setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
        toast.success('Đã lưu chỉ tiêu.');
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
      return;
    }

    if (current.kind === 'note') {
      const existing = plan.actions.find(a => a.id === current.actionId);
      const nextVal = trimmed || null;
      if ((existing?.note ?? null) === nextVal) {
        cancelInline();
        return;
      }
      setSavingInline(true);
      try {
        const updated = await savePlan<ActionDto>(`/action-plan/actions/${current.actionId}`, 'PATCH', {
          note: nextVal,
        });
        setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
        toast.success('Đã lưu ghi chú.');
        cancelInline();
      } catch (error) {
        if (!handleAuthFailure(error)) toast.error(apiMessage(error));
        committingRef.current = false;
      } finally {
        setSavingInline(false);
      }
    }
  }

  function handleSingleLineKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitInline();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelInline();
    }
  }

  function handleMultiLineKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void commitInline();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelInline();
    }
  }

  async function clearCellValue(action: ActionDto, cell: 'note' | 'block' | PeriodType) {
    setContextMenu(null);
    try {
      const payload = cell === 'note'
        ? { note: null }
        : cell === 'block'
          ? { blockIds: [] }
          : { targets: { [cell]: null } };
      const updated = await savePlan<ActionDto>(`/action-plan/actions/${action.id}`, 'PATCH', payload);
      setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
      toast.success('Đã xóa nội dung ô.');
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    }
  }

  async function handleSaveBlocks(blockIds: string[]) {
    if (!blockPickerAction) return;
    try {
      const updated = await savePlan<ActionDto>(`/action-plan/actions/${blockPickerAction.id}`, 'PATCH', { blockIds });
      setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
      setBlockPickerAction(null);
      toast.success(`Đã cập nhật Block cho "${updated.name}".`);
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    }
  }

  async function executeEarlyCompletion() {
    if (!earlyActionPrompt || savingEarlyAction) return;
    setSavingEarlyAction(true);
    try {
      const { mode, action } = earlyActionPrompt;
      const updated = mode === 'complete'
        ? await savePlan<ActionDto>(`/action-plan/actions/${action.id}/complete-early`, 'POST', {})
        : await deletePlan<ActionDto>(`/action-plan/actions/${action.id}/complete-early`);
      setPlan(prev => ({ ...prev, actions: upsertByName(prev.actions, updated) }));
      setEarlyActionPrompt(null);
      toast.success(
        mode === 'complete'
          ? `Đã đánh dấu hoàn thành sớm cho Action "${updated.name}".`
          : `Đã hoàn tác hoàn thành sớm cho Action "${updated.name}".`,
      );
      router.refresh();
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    } finally {
      setSavingEarlyAction(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.kind === 'field') {
        await deletePlan<{ id: string }>(`/action-plan/fields/${confirmDelete.field.id}`);
        const deletedFieldId = confirmDelete.field.id;
        setPlan(prev => ({
          fields: prev.fields.filter(f => f.id !== deletedFieldId),
          goals: prev.goals
            .map(g => ({ ...g, fieldIds: g.fieldIds.filter(id => id !== deletedFieldId) }))
            .filter(g => g.fieldIds.length > 0),
          actions: prev.actions.filter(a => a.fieldId !== deletedFieldId),
        }));
        toast.success(`Đã xóa lĩnh vực "${confirmDelete.field.name}".`);
      } else if (confirmDelete.kind === 'goal') {
        await deletePlan<{ id: string }>(`/action-plan/goals/${confirmDelete.goal.id}`);
        const deletedGoalId = confirmDelete.goal.id;
        setPlan(prev => ({
          ...prev,
          goals: prev.goals.filter(g => g.id !== deletedGoalId),
        }));
        toast.success('Đã xóa mục tiêu.');
      } else {
        await deletePlan<{ id: string }>(`/action-plan/actions/${confirmDelete.action.id}`);
        const deletedActionId = confirmDelete.action.id;
        setPlan(prev => ({
          ...prev,
          actions: prev.actions.filter(a => a.id !== deletedActionId),
        }));
        toast.success(`Đã xóa Action "${confirmDelete.action.name}".`);
      }
      setConfirmDelete(null);
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    } finally {
      setDeleting(false);
    }
  }

  async function handleUnlinkGoal(goal: ActionGoalDto, field: ActionFieldDto) {
    setContextMenu(null);
    try {
      const result = await deletePlan<{ goalId: string; fieldId: string; goalDeleted: boolean }>(
        `/action-plan/goals/${goal.id}/fields/${field.id}`,
      );
      setPlan(prev => ({
        ...prev,
        goals: result.goalDeleted
          ? prev.goals.filter(g => g.id !== goal.id)
          : prev.goals.map(g => g.id === goal.id ? { ...g, fieldIds: g.fieldIds.filter(id => id !== field.id) } : g),
      }));
      toast.success(`Đã gỡ mục tiêu khỏi lĩnh vực "${field.name}".`);
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    }
  }

  async function handleGoalDropAction(mode: 'LINK' | 'MOVE') {
    if (!goalDropPrompt) return;
    setSavingGoalAssign(true);
    try {
      const updatedGoal = await savePlan<ActionGoalDto>(
        `/action-plan/goals/${goalDropPrompt.goal.id}/fields`,
        'POST',
        {
          targetFieldId: goalDropPrompt.targetField.id,
          sourceFieldId: goalDropPrompt.sourceField.id,
          mode,
        },
      );
      setPlan(prev => ({
        ...prev,
        goals: upsertByName(prev.goals, updatedGoal),
      }));
      toast.success(
        mode === 'LINK'
          ? `Đã liên kết thêm mục tiêu vào lĩnh vực "${goalDropPrompt.targetField.name}".`
          : `Đã chuyển mục tiêu từ "${goalDropPrompt.sourceField.name}" sang "${goalDropPrompt.targetField.name}".`,
      );
      setGoalDropPrompt(null);
    } catch (error) {
      if (!handleAuthFailure(error)) toast.error(apiMessage(error));
    } finally {
      setSavingGoalAssign(false);
    }
  }

  function openContextMenu(event: MouseEvent, target: ContextMenuState['target']) {
    const canUseLogs = target.kind === 'action-cell' && canReadLogs
      && (canWriteLogs || logActionIds.includes(target.action.id));
    if (!canWrite && !canUseLogs) return;
    event.preventDefault();
    const menuWidth = 220;
    const menuHeight = 230;
    const x = Math.min(event.clientX, window.innerWidth - menuWidth - 10);
    const y = Math.min(event.clientY, window.innerHeight - menuHeight - 10);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), target });
  }

  function handleGoalDragStart(event: DragEvent, goal: ActionGoalDto, sourceFieldId: string) {
    if (!canWrite) return;
    setDraggingGoal({ goalId: goal.id, sourceFieldId });
    event.dataTransfer.effectAllowed = 'copyMove';
    event.dataTransfer.setData('text/plain', JSON.stringify({ goalId: goal.id, sourceFieldId }));
  }

  function handleFieldDragOver(event: DragEvent, targetFieldId: string) {
    if (!draggingGoal || draggingGoal.sourceFieldId === targetFieldId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverFieldId !== targetFieldId) setDragOverFieldId(targetFieldId);
  }

  function handleFieldDrop(event: DragEvent, targetField: ActionFieldDto) {
    event.preventDefault();
    const currentDrag = draggingGoal;
    setDraggingGoal(null);
    setDragOverFieldId(null);
    if (!currentDrag || currentDrag.sourceFieldId === targetField.id) return;

    const goal = plan.goals.find(g => g.id === currentDrag.goalId);
    const sourceField = plan.fields.find(f => f.id === currentDrag.sourceFieldId);
    if (!goal || !sourceField) return;
    setGoalDropPrompt({ goal, sourceField, targetField });
  }

  if (!hasSchedule) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-6 text-center">
        <div className="max-w-lg space-y-4">
          <div className="mx-auto grid size-12 place-items-center rounded-xl bg-teal-50 text-teal-800">
            <CalendarDays size={24} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">Khởi tạo kế hoạch 3 năm trước khi thiết lập Action Plan</h1>
            <p className="text-sm text-slate-600">
              Mỗi Action Plan thuộc về một chu kỳ 3 năm. Hãy chọn ngày bắt đầu kế hoạch để hệ thống tạo lịch Daily, Weekly, Monthly, Quarterly, Yearly và Triennially trước khi thêm Lĩnh vực, Mục tiêu và Action.
            </p>
          </div>
          {canWrite ? (
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <input
                type="date"
                aria-label="Ngày bắt đầu kế hoạch 3 năm"
                value={startDateDraft}
                disabled={savingSchedule}
                onChange={event => setStartDateDraft(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
              />
              {previewEndDate && (
                <span className="text-xs font-medium text-slate-600">
                  → Kết thúc: <strong className="text-slate-900">{formatCalendarDateVn(previewEndDate)}</strong> (3 năm)
                </span>
              )}
              <Button
                type="button"
                disabled={savingSchedule || !previewEndDate}
                onClick={requestScheduleSave}
              >
                {savingSchedule ? 'Đang tạo lịch…' : 'Tạo lịch 3 năm'}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Tài khoản chưa có quyền tạo lịch kế hoạch 3 năm.</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs">
            <CalendarDays size={14} aria-hidden="true" className="text-teal-700" />
            <input
              type="date"
              aria-label="Ngày bắt đầu kế hoạch 3 năm"
              value={startDateDraft}
              disabled={!canWrite || savingSchedule}
              onChange={event => setStartDateDraft(event.target.value)}
              className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-900 outline-none focus:border-teal-700"
            />
            {previewEndDate && (
              <span className="hidden text-slate-600 sm:inline">
                → <strong className="text-slate-900">{formatCalendarDateVn(previewEndDate)}</strong>
              </span>
            )}
            {canWrite && scheduleChanged && (
              <Button
                type="button"
                disabled={savingSchedule || !previewEndDate}
                onClick={requestScheduleSave}
                className="min-h-7 px-2 py-0.5 text-xs"
              >
                {savingSchedule ? 'Đang lưu…' : 'Lưu mốc'}
              </Button>
            )}
            {canWrite && (
              <Button type="button" variant="outline" disabled={savingSchedule} onClick={() => {
                const endDate = new Date(schedule.endDate ?? applicationDate());
                endDate.setUTCDate(endDate.getUTCDate() + 1);
                setNewScheduleStart(endDate.toISOString().slice(0, 10));
              }} className="min-h-7 px-2 py-0.5 text-xs">
                <Plus size={13} aria-hidden="true" /> Kế hoạch 3 năm
              </Button>
            )}
          </div>

          <span aria-hidden="true" className="hidden h-4 w-px bg-slate-200 sm:inline-block" />

          <div className="relative">
            <Search size={13} aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              placeholder="Tìm nhanh…"
              aria-label="Tìm trong Action Plan"
              className="w-40 rounded border border-slate-300 bg-white py-1 pl-7 pr-2 text-xs outline-none focus:border-teal-700 sm:w-48"
            />
          </div>

          <select
            aria-label="Lọc theo lĩnh vực"
            value={selectedFieldId}
            onChange={event => setSelectedFieldId(event.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-teal-700"
          >
            <option value="">Tất cả lĩnh vực ({plan.fields.length})</option>
            {plan.fields.map(field => (
              <option key={field.id} value={field.id}>{field.name}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            disabled={busyDownload}
            onClick={() => void handleDownloadExcel()}
            className="min-h-7 px-2.5 py-1 text-xs"
          >
            <Download size={13} aria-hidden="true" />
            {busyDownload ? 'Đang tải…' : 'Tải Excel'}
          </Button>
          {canWrite && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={event => void handleImportExcel(event.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                disabled={busyImport}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-7 px-2.5 py-1 text-xs"
              >
                <Upload size={13} aria-hidden="true" />
                {busyImport ? 'Đang nhập…' : 'Import Excel'}
              </Button>
              <Button
                type="button"
                onClick={() => startInline({ kind: 'new-field' }, '')}
                className="min-h-7 px-2.5 py-1 text-xs"
              >
                <Plus size={13} aria-hidden="true" />
                Lĩnh vực
              </Button>
            </>
          )}
        </div>
      </div>

      <div
        className="workspace-panel rounded-lg border border-slate-200 bg-white"
        role="region"
        aria-label="Bảng Action Plan"
        tabIndex={0}
      >
        <table className="w-full min-w-[1320px] border-separate border-spacing-0 text-left text-xs">
          <thead>
            <tr>
              <th
                rowSpan={2}
                scope="col"
                className="sticky left-0 top-0 z-30 w-44 min-w-40 border-b border-r border-teal-700 bg-teal-800 px-3 py-2 text-center font-bold text-white"
              >
                Field
              </th>
              <th
                rowSpan={2}
                scope="col"
                className="sticky top-0 z-20 w-56 min-w-48 border-b border-r border-teal-700 bg-teal-800 px-3 py-2 text-center font-bold text-white"
              >
                GOAL
              </th>
              <th
                rowSpan={2}
                scope="col"
                className="sticky top-0 z-20 w-48 min-w-44 border-b border-r border-teal-600 bg-teal-700 px-3 py-2 text-center font-bold text-white"
              >
                ACTION
              </th>
              <th
                colSpan={6}
                scope="colgroup"
                className="sticky top-0 z-20 border-b border-r border-teal-700 bg-teal-800 px-3 py-1.5 text-center font-bold text-white"
              >
                Quantity / Quality (Estimate)
              </th>
              <th
                rowSpan={2}
                scope="col"
                className="sticky top-0 z-20 w-56 min-w-48 border-b border-r border-teal-700 bg-teal-800 px-3 py-2 text-center font-bold text-white"
              >
                NOTE
              </th>
              <th
                rowSpan={2}
                scope="col"
                className="sticky top-0 z-20 w-36 min-w-32 border-b border-teal-700 bg-teal-900 px-3 py-2 text-center font-bold text-white"
              >
                BLOCK
              </th>
            </tr>
            <tr>
              {periodColumnOrder.map(type => (
                <th
                  key={type}
                  scope="col"
                  className="sticky top-[29px] z-20 min-w-32 border-b border-r border-teal-600 bg-teal-700 px-2 py-1.5 text-center font-bold text-white"
                >
                  {periodColumnHeaders[type]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(group => {
              const palette = getFieldColor(group.colorIndex);
              const isDropTarget = dragOverFieldId === group.field.id;
              const isEditingThisField = inlineEdit?.kind === 'field' && inlineEdit.fieldId === group.field.id;
              const isAddingNewGoal = inlineEdit?.kind === 'new-goal' && inlineEdit.fieldId === group.field.id;
              const addingNewActionRow = inlineEdit?.kind === 'new-action'
                && inlineEdit.fieldId === group.field.id
                && group.actions.length > 0;

              const rowItems: Array<ActionDto | 'NEW_ACTION_ROW' | null> = group.actions.length > 0
                ? [...group.actions, ...(addingNewActionRow ? ['NEW_ACTION_ROW' as const] : [])]
                : [null];

              return (
                <Fragment key={group.field.id}>
                  {rowItems.map((actionItem, actionIdx) => {
                    const showFieldAndGoalCells = actionIdx === 0;
                    const action = actionItem && actionItem !== 'NEW_ACTION_ROW' ? actionItem : null;
                    const isInlineNewActionSlot = actionItem === 'NEW_ACTION_ROW' || (
                      actionItem === null
                      && inlineEdit?.kind === 'new-action'
                      && inlineEdit.fieldId === group.field.id
                    );

                    const rowKey = action
                      ? action.id
                      : actionItem === 'NEW_ACTION_ROW'
                        ? `${group.field.id}-new-action`
                        : `${group.field.id}-empty`;

                    return (
                      <tr
                        key={rowKey}
                        id={action ? `action-${action.id}` : undefined}
                        onDragOver={event => handleFieldDragOver(event, group.field.id)}
                        onDrop={event => handleFieldDrop(event, group.field)}
                        className={`scroll-mt-24 ${isDropTarget ? 'bg-teal-50/90' : palette.rowBg}`}
                      >
                        {showFieldAndGoalCells && (
                          <>
                            <td
                              rowSpan={group.totalRows}
                              onDoubleClick={() => startInline({ kind: 'field', fieldId: group.field.id }, group.field.name)}
                              onContextMenu={event => openContextMenu(event, { kind: 'field', field: group.field })}
                              title={canWrite ? 'Nhấp đúp để sửa • Chuột phải để mở menu' : undefined}
                              className={`sticky left-0 z-10 cursor-pointer border-b border-r border-slate-300 ${
                                isDropTarget ? 'bg-teal-100 ring-2 ring-inset ring-teal-600' : palette.cellBg
                              } px-2.5 py-2 align-middle font-bold text-slate-900 select-none`}
                            >
                              {isEditingThisField ? (
                                <input
                                  autoFocus
                                  disabled={savingInline}
                                  value={draftText}
                                  onChange={event => setDraftText(event.target.value)}
                                  onBlur={() => void commitInline()}
                                  onKeyDown={handleSingleLineKey}
                                  className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none ring-2 ring-teal-100"
                                />
                              ) : (
                                <span className="wrap-anywhere text-[13px] leading-snug">{group.field.name}</span>
                              )}
                            </td>

                            <td
                              rowSpan={group.totalRows}
                              onDoubleClick={() => {
                                if (group.goals.length === 0 && !isAddingNewGoal) {
                                  startInline({ kind: 'new-goal', fieldId: group.field.id }, '');
                                }
                              }}
                              onContextMenu={event => openContextMenu(event, {
                                kind: 'goal',
                                field: group.field,
                                goal: null,
                              })}
                              title={
                                canWrite
                                  ? group.goals.length > 0
                                    ? 'Nhấp đúp vào mục tiêu để sửa • Kéo thả sang lĩnh vực khác • Chuột phải để mở menu'
                                    : 'Nhấp đúp để thêm mục tiêu'
                                  : undefined
                              }
                              className={`border-b border-r border-slate-300 ${
                                isDropTarget ? 'bg-teal-50' : palette.cellBg
                              } px-2.5 py-2 align-middle text-slate-800 ${canWrite ? 'cursor-pointer' : ''}`}
                            >
                              <div className="space-y-2">
                                {group.goals.map((goal, goalIdx) => {
                                  const isEditingThisGoal = inlineEdit?.kind === 'goal'
                                    && inlineEdit.goalId === goal.id
                                    && inlineEdit.fieldId === group.field.id;

                                  return (
                                    <div
                                      key={goal.id}
                                      draggable={canWrite && !isEditingThisGoal}
                                      onDragStart={event => handleGoalDragStart(event, goal, group.field.id)}
                                      onDragEnd={() => {
                                        setDraggingGoal(null);
                                        setDragOverFieldId(null);
                                      }}
                                      onDoubleClick={event => {
                                        event.stopPropagation();
                                        startInline({ kind: 'goal', goalId: goal.id, fieldId: group.field.id }, goal.name);
                                      }}
                                      onContextMenu={event => {
                                        event.stopPropagation();
                                        openContextMenu(event, { kind: 'goal', field: group.field, goal });
                                      }}
                                      className={goalIdx > 0 ? 'border-t border-slate-300/60 pt-2' : undefined}
                                    >
                                      {isEditingThisGoal ? (
                                        <textarea
                                          autoFocus
                                          rows={3}
                                          disabled={savingInline}
                                          value={draftText}
                                          placeholder="Nhập mục tiêu (Ctrl+Enter để lưu)…"
                                          onChange={event => setDraftText(event.target.value)}
                                          onBlur={() => void commitInline()}
                                          onKeyDown={handleMultiLineKey}
                                          className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs text-slate-900 outline-none ring-2 ring-teal-100"
                                        />
                                      ) : (
                                        <div className="group/goal flex items-start gap-1">
                                          {canWrite && (
                                            <GripVertical
                                              size={13}
                                              aria-hidden="true"
                                              className="mt-0.5 shrink-0 cursor-grab text-slate-400 opacity-50 group-hover/goal:opacity-100"
                                            />
                                          )}
                                          <div className="min-w-0 flex-1">
                                            <p className="whitespace-pre-line wrap-anywhere leading-relaxed">{goal.name}</p>
                                            {goal.fieldIds.length > 1 && (
                                              <span className="mt-1 inline-flex items-center gap-1 rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-900">
                                                <Link2 size={10} aria-hidden="true" />
                                                {goal.fieldIds.length} lĩnh vực
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}

                                {isAddingNewGoal && (
                                  <div className={group.goals.length > 0 ? 'border-t border-slate-300/60 pt-2' : undefined}>
                                    <textarea
                                      autoFocus
                                      rows={2}
                                      disabled={savingInline}
                                      value={draftText}
                                      placeholder="Nhập mục tiêu mới (Ctrl+Enter để lưu)…"
                                      onChange={event => setDraftText(event.target.value)}
                                      onBlur={() => void commitInline()}
                                      onKeyDown={handleMultiLineKey}
                                      className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs text-slate-900 outline-none ring-2 ring-teal-100"
                                    />
                                  </div>
                                )}

                                {group.goals.length === 0 && !isAddingNewGoal && (
                                  <span className="text-slate-400 italic">Nhấp đúp thêm mục tiêu…</span>
                                )}
                              </div>
                            </td>
                          </>
                        )}

                        {action ? (
                          <>
                            <td
                              onDoubleClick={() => startInline({ kind: 'action-name', actionId: action.id }, action.name)}
                              onContextMenu={event => openContextMenu(event, {
                                kind: 'action-cell',
                                field: group.field,
                                action,
                                cell: 'name',
                              })}
                              className="cursor-pointer border-b border-r border-slate-200 px-2.5 py-2 align-middle font-semibold text-slate-900 wrap-anywhere hover:bg-teal-50/40"
                            >
                              {inlineEdit?.kind === 'action-name' && inlineEdit.actionId === action.id ? (
                                <input
                                  autoFocus
                                  disabled={savingInline}
                                  value={draftText}
                                  onChange={event => setDraftText(event.target.value)}
                                  onBlur={() => void commitInline()}
                                  onKeyDown={handleSingleLineKey}
                                  className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none ring-2 ring-teal-100"
                                />
                              ) : (
                                <div className="space-y-1">
                                  <span>{action.name}</span>
                                  {action.completedEarlyDate && (
                                    <div>
                                      <span
                                        title={`Đã hoàn thành sớm ngày ${formatCalendarDateVn(action.completedEarlyDate)}`}
                                        className="inline-flex items-center gap-1 rounded border border-teal-300 bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-teal-900"
                                      >
                                        <CheckCircle2 size={10} aria-hidden="true" />
                                        COMPLETED EARLY
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>

                            {periodColumnOrder.map(type => {
                              const editingTarget = inlineEdit?.kind === 'target'
                                && inlineEdit.actionId === action.id
                                && inlineEdit.periodType === type;
                              return (
                                <td
                                  key={type}
                                  onDoubleClick={() => startInline({ kind: 'target', actionId: action.id, periodType: type }, action.targets[type] ?? '')}
                                  onContextMenu={event => openContextMenu(event, {
                                    kind: 'action-cell',
                                    field: group.field,
                                    action,
                                    cell: type,
                                  })}
                                  className="cursor-pointer border-b border-r border-slate-200 px-2 py-2 align-middle text-slate-800 whitespace-pre-line wrap-anywhere hover:bg-teal-50/40"
                                >
                                  {editingTarget ? (
                                    <input
                                      autoFocus
                                      disabled={savingInline}
                                      value={draftText}
                                      onChange={event => setDraftText(event.target.value)}
                                      onBlur={() => void commitInline()}
                                      onKeyDown={handleSingleLineKey}
                                      className="w-full rounded border border-teal-600 bg-white px-1.5 py-1 text-xs text-slate-900 outline-none ring-2 ring-teal-100"
                                    />
                                  ) : (
                                    action.targets[type] ?? <span className="text-slate-300">—</span>
                                  )}
                                </td>
                              );
                            })}

                            <td
                              onDoubleClick={() => startInline({ kind: 'note', actionId: action.id }, action.note ?? '')}
                              onContextMenu={event => openContextMenu(event, {
                                kind: 'action-cell',
                                field: group.field,
                                action,
                                cell: 'note',
                              })}
                              className="cursor-pointer border-b border-r border-slate-200 px-2 py-2 align-middle text-slate-700 whitespace-pre-line wrap-anywhere hover:bg-teal-50/40"
                            >
                              {inlineEdit?.kind === 'note' && inlineEdit.actionId === action.id ? (
                                <textarea
                                  autoFocus
                                  rows={2}
                                  disabled={savingInline}
                                  value={draftText}
                                  onChange={event => setDraftText(event.target.value)}
                                  onBlur={() => void commitInline()}
                                  onKeyDown={handleMultiLineKey}
                                  className="w-full rounded border border-teal-600 bg-white px-1.5 py-1 text-xs text-slate-900 outline-none ring-2 ring-teal-100"
                                />
                              ) : (
                                action.note ?? <span className="text-slate-300">—</span>
                              )}
                            </td>

                            <td
                              onDoubleClick={() => canWrite && setBlockPickerAction(action)}
                              onContextMenu={event => openContextMenu(event, {
                                kind: 'action-cell',
                                field: group.field,
                                action,
                                cell: 'block',
                              })}
                              title={canWrite ? 'Nhấp đúp để chọn Block từ danh mục khối' : undefined}
                              className="cursor-pointer border-b border-slate-200 px-2 py-2 text-center align-middle hover:bg-teal-50/40"
                            >
                              {action.blocks.length > 0 ? (
                                <div className="flex flex-wrap justify-center gap-1">
                                  {action.blocks.map(block => (
                                    <span
                                      key={block.id}
                                      title={block.name}
                                      className="inline-block rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-teal-900"
                                    >
                                      {block.code}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </>
                        ) : (
                          <td
                            colSpan={9}
                            onDoubleClick={() => startInline({
                              kind: 'new-action',
                              fieldId: group.field.id,
                            }, '')}
                            onContextMenu={event => openContextMenu(event, {
                              kind: 'empty-action',
                              field: group.field,
                            })}
                            className="cursor-pointer border-b border-slate-200 px-2.5 py-2 text-slate-400 hover:bg-teal-50/40"
                          >
                            {isInlineNewActionSlot ? (
                              <input
                                autoFocus
                                disabled={savingInline}
                                value={draftText}
                                placeholder="Nhập tên Action mới rồi nhấn Enter…"
                                onChange={event => setDraftText(event.target.value)}
                                onBlur={() => void commitInline()}
                                onKeyDown={handleSingleLineKey}
                                className="w-72 max-w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs font-medium text-slate-900 outline-none ring-2 ring-teal-100"
                              />
                            ) : (
                              <span className="italic">Nhấp đúp để thêm Action mới…</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}

            {canWrite && (
              <tr
                onDoubleClick={() => startInline({ kind: 'new-field' }, '')}
                className="cursor-pointer bg-slate-50/70 hover:bg-teal-50/40"
              >
                <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-500">
                  {inlineEdit?.kind === 'new-field' ? (
                    <input
                      autoFocus
                      disabled={savingInline}
                      value={draftText}
                      placeholder="Tên lĩnh vực mới…"
                      onChange={event => setDraftText(event.target.value)}
                      onBlur={() => void commitInline()}
                      onKeyDown={handleSingleLineKey}
                      className="w-full rounded border border-teal-600 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none ring-2 ring-teal-100"
                    />
                  ) : (
                    <span className="italic">+ Nhấp đúp thêm lĩnh vực…</span>
                  )}
                </td>
                <td colSpan={10} className="border-b border-slate-200 px-2.5 py-2 text-[11px] text-slate-400">
                  Nhấp đúp vào bất kỳ ô nào để chỉnh sửa trực tiếp • Chuột phải để mở menu thao tác • Kéo thả GOAL sang lĩnh vực khác để liên kết hoặc di chuyển
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {contextMenu && (
        <div
          ref={menuRef}
          role="menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-xs shadow-xl"
        >
          {contextMenu.target.kind === 'field' && canWrite && (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => startInline({ kind: 'field', fieldId: contextMenu.target.kind === 'field' ? contextMenu.target.field.id : '' }, contextMenu.target.kind === 'field' ? contextMenu.target.field.name : '')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
              >
                <Pencil size={13} aria-hidden="true" /> Sửa lĩnh vực
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => startInline({ kind: 'new-goal', fieldId: contextMenu.target.kind === 'field' ? contextMenu.target.field.id : '' }, '')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
              >
                <Plus size={13} aria-hidden="true" /> Thêm mục tiêu
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => startInline({ kind: 'new-action', fieldId: contextMenu.target.kind === 'field' ? contextMenu.target.field.id : '' }, '')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
              >
                <Plus size={13} aria-hidden="true" /> Thêm Action
              </button>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const field = contextMenu.target.kind === 'field' ? contextMenu.target.field : null;
                  setContextMenu(null);
                  if (field) setConfirmDelete({ kind: 'field', field });
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 size={13} aria-hidden="true" /> Xóa lĩnh vực
              </button>
            </>
          )}

          {contextMenu.target.kind === 'goal' && canWrite && (() => {
            const { field, goal } = contextMenu.target;
            return (
              <>
                {goal && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => startInline({ kind: 'goal', goalId: goal.id, fieldId: field.id }, goal.name)}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                  >
                    <Pencil size={13} aria-hidden="true" /> Sửa mục tiêu
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startInline({ kind: 'new-goal', fieldId: field.id }, '')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                >
                  <Plus size={13} aria-hidden="true" /> Thêm mục tiêu
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startInline({ kind: 'new-action', fieldId: field.id }, '')}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                >
                  <Plus size={13} aria-hidden="true" /> Thêm Action
                </button>
                {goal && (
                  <>
                    <div className="my-1 border-t border-slate-100" />
                    {goal.fieldIds.length > 1 && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void handleUnlinkGoal(goal, field)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-amber-800 hover:bg-amber-50"
                      >
                        <Unlink size={13} aria-hidden="true" /> Gỡ khỏi "{field.name}"
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setContextMenu(null);
                        setConfirmDelete({ kind: 'goal', goal });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} aria-hidden="true" /> Xóa mục tiêu
                    </button>
                  </>
                )}
              </>
            );
          })()}

          {contextMenu.target.kind === 'empty-action' && canWrite && (() => {
            const { field } = contextMenu.target;
            return (
              <button
                type="button"
                role="menuitem"
                onClick={() => startInline({ kind: 'new-action', fieldId: field.id }, '')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
              >
                <Plus size={13} aria-hidden="true" /> Thêm Action mới
              </button>
            );
          })()}

          {contextMenu.target.kind === 'action-cell' && (() => {
            const { field, action, cell } = contextMenu.target;
            return (
              <>
                {canWrite && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setContextMenu(null);
                        if (cell === 'block') setBlockPickerAction(action);
                        else if (cell === 'name') startInline({ kind: 'action-name', actionId: action.id }, action.name);
                        else if (cell === 'note') startInline({ kind: 'note', actionId: action.id }, action.note ?? '');
                        else startInline({ kind: 'target', actionId: action.id, periodType: cell }, action.targets[cell] ?? '');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                    >
                      <Pencil size={13} aria-hidden="true" /> {cell === 'block' ? 'Chọn Block' : 'Sửa ô này'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => startInline({ kind: 'new-action', fieldId: field.id }, '')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                    >
                      <Plus size={13} aria-hidden="true" /> Thêm Action trong lĩnh vực
                    </button>
                    {cell !== 'name' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void clearCellValue(action, cell)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Eraser size={13} aria-hidden="true" /> Xóa nội dung ô này
                      </button>
                    )}
                    <div className="my-1 border-t border-slate-100" />
                    {action.completedEarlyDate ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenu(null);
                          setEarlyActionPrompt({ mode: 'undo', action });
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-amber-800 hover:bg-amber-50"
                      >
                        <RotateCcw size={13} aria-hidden="true" /> Hoàn tác hoàn thành sớm
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenu(null);
                          setEarlyActionPrompt({ mode: 'complete', action });
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-teal-800 hover:bg-teal-50"
                      >
                        <CheckCircle2 size={13} aria-hidden="true" /> Hoàn thành
                      </button>
                    )}
                  </>
                )}
                {canReadLogs && (canWriteLogs || logActionIds.includes(action.id)) && (
                  <>
                    {canWrite && <div className="my-1 border-t border-slate-100" />}
                    {canWriteLogs && !logActionIds.includes(action.id) && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => void linkActionLog(action)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                      >
                        <Link2 size={13} aria-hidden="true" /> Liên kết với Action Log
                      </button>
                    )}
                    {logActionIds.includes(action.id) && <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setContextMenu(null);
                        router.push(`/action-logs?actionId=${action.id}`);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-slate-800 hover:bg-teal-50 hover:text-teal-900"
                    >
                      <FileText size={13} aria-hidden="true" /> Xem Action Log
                    </button>}
                  </>
                )}
                {canWrite && (
                  <>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setContextMenu(null);
                        setConfirmDelete({ kind: 'action', action });
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 size={13} aria-hidden="true" /> Xóa Action
                    </button>
                  </>
                )}
              </>
            );
          })()}
        </div>
      )}

      {blockPickerAction && (
        <BlockMultiPickerDialog
          actionName={blockPickerAction.name}
          blocks={blocks}
          selectedBlockIds={blockPickerAction.blockIds}
          canCreateBlock={canWriteBlocks}
          onBlockCreated={created => setBlocks(prev => [...prev, created].sort((a, b) => a.code.localeCompare(b.code)))}
          onSave={handleSaveBlocks}
          onClose={() => setBlockPickerAction(null)}
        />
      )}

      {goalDropPrompt && (
        <WorkspaceDialog
          title="Kéo thả mục tiêu sang lĩnh vực khác"
          size="md"
          onClose={() => !savingGoalAssign && setGoalDropPrompt(null)}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-semibold text-slate-900 whitespace-pre-line">{goalDropPrompt.goal.name}</p>
              <p className="mt-1.5 text-slate-600">
                Từ <strong>{goalDropPrompt.sourceField.name}</strong> → <strong>{goalDropPrompt.targetField.name}</strong>
              </p>
            </div>
            <p className="text-xs text-slate-600">Bạn muốn xử lý mối quan hệ giữa mục tiêu này với hai lĩnh vực như thế nào?</p>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={savingGoalAssign}
                onClick={() => void handleGoalDropAction('LINK')}
                className="justify-start text-left"
              >
                <Link2 size={15} aria-hidden="true" />
                Chỉ thêm mối quan hệ mới (giữ ở "{goalDropPrompt.sourceField.name}" và thêm vào "{goalDropPrompt.targetField.name}")
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={savingGoalAssign}
                onClick={() => void handleGoalDropAction('MOVE')}
                className="justify-start text-left"
              >
                <ArrowRightLeft size={15} aria-hidden="true" />
                Xóa khỏi "{goalDropPrompt.sourceField.name}" và chuyển sang "{goalDropPrompt.targetField.name}"
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={savingGoalAssign}
                onClick={() => setGoalDropPrompt(null)}
                className="self-end"
              >
                Hủy
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {earlyActionPrompt && (
        <WorkspaceDialog
          title={earlyActionPrompt.mode === 'complete' ? 'Hoàn thành sớm Action' : 'Hoàn tác hoàn thành sớm'}
          size="md"
          onClose={() => !savingEarlyAction && setEarlyActionPrompt(null)}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">{earlyActionPrompt.action.name}</p>
            {earlyActionPrompt.mode === 'complete' ? (
              <ul className="list-disc space-y-1 pl-5 text-xs text-slate-600">
                <li>Đánh dấu <strong>FINISHED</strong> cho Daily ngày hôm nay nếu ô hôm nay đang trống.</li>
                <li>Đánh dấu <strong>COMPLETED EARLY</strong> (chỉ đọc) từ ngày mai đến ngày cuối của kế hoạch Daily.</li>
                <li>Cập nhật trạng thái <strong>COMPLETED EARLY</strong> (chỉ đọc) cho các kỳ từ Weekly đến Triennially hiện tại và tương lai.</li>
                <li>Bạn có thể hoàn tác bất cứ lúc nào ngay trong Action Plan.</li>
              </ul>
            ) : (
              <p className="text-xs text-slate-600">
                Hệ thống sẽ gỡ toàn bộ trạng thái <strong>COMPLETED EARLY</strong> của Action này (từ Daily đến Triennially) và khôi phục lại trạng thái trước khi hoàn thành sớm.
              </p>
            )}
            <div className="workspace-form-actions">
              <Button type="button" disabled={savingEarlyAction} onClick={() => void executeEarlyCompletion()}>
                {savingEarlyAction
                  ? 'Đang xử lý…'
                  : earlyActionPrompt.mode === 'complete'
                    ? 'Xác nhận hoàn thành'
                    : 'Xác nhận hoàn tác'}
              </Button>
              <Button type="button" variant="outline" disabled={savingEarlyAction} onClick={() => setEarlyActionPrompt(null)}>
                Hủy
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {confirmDelete && (
        <WorkspaceDialog
          title={
            confirmDelete.kind === 'field'
              ? 'Xóa lĩnh vực'
              : confirmDelete.kind === 'goal'
                ? 'Xóa mục tiêu'
                : 'Xóa Action'
          }
          size="md"
          onClose={() => !deleting && setConfirmDelete(null)}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              {confirmDelete.kind === 'field'
                ? `Bạn có chắc muốn xóa lĩnh vực "${confirmDelete.field.name}" cùng toàn bộ Action bên trong?`
                : confirmDelete.kind === 'goal'
                  ? `Bạn có chắc muốn xóa mục tiêu này khỏi tất cả lĩnh vực đang liên kết?`
                  : `Bạn có chắc muốn xóa Action "${confirmDelete.action.name}"?`}
            </p>
            <div className="workspace-form-actions">
              <Button type="button" disabled={deleting} onClick={() => void executeDelete()} className="bg-red-700 hover:bg-red-800">
                {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
              </Button>
              <Button type="button" variant="outline" disabled={deleting} onClick={() => setConfirmDelete(null)}>
                Hủy
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}

      {registeringAction && (
        <RegisterActionLogDialog action={registeringAction} onClose={() => setRegisteringAction(null)} />
      )}

      {newScheduleStart !== null && (
        <WorkspaceDialog title="Tạo kế hoạch 3 năm" size="md" onClose={() => setNewScheduleStart(null)}>
          <form className="space-y-4" onSubmit={event => {
            event.preventDefault();
            void applyScheduleStartDate(true);
          }}>
            <label className="block space-y-1.5 text-sm font-semibold">
              <span>Ngày bắt đầu</span>
              <input type="date" className="form-input" required max="9996-12-31" value={newScheduleStart}
                disabled={savingSchedule} onChange={event => setNewScheduleStart(event.target.value)} />
            </label>
            <Button type="submit" disabled={savingSchedule}>{savingSchedule ? 'Đang tạo…' : 'Tạo kế hoạch'}</Button>
          </form>
        </WorkspaceDialog>
      )}

      {confirmingSchedule && (
        <WorkspaceDialog
          title="Cập nhật ngày bắt đầu kế hoạch 3 năm"
          size="md"
          onClose={() => !savingSchedule && setConfirmingSchedule(false)}
        >
          <div className="space-y-4 text-sm text-slate-700">
            <p>
              Chu kỳ hiện tại:{' '}
              <strong>
                {schedule.startDate ? formatCalendarDateVn(schedule.startDate) : '—'} –{' '}
                {schedule.endDate ? formatCalendarDateVn(schedule.endDate) : '—'}
              </strong>
            </p>
            <p>
              Chu kỳ mới (3 năm):{' '}
              <strong className="text-teal-800">
                {formatCalendarDateVn(startDateDraft)} – {previewEndDate ? formatCalendarDateVn(previewEndDate) : '—'}
              </strong>
            </p>
            <p className="text-xs text-slate-600">
              Hệ thống sẽ cập nhật lại toàn bộ lịch Daily, Weekly, Monthly, Quarterly, Yearly và Triennially.
              Trạng thái ở các ngày/tháng trùng mốc vẫn được giữ nguyên.
            </p>
            <div className="workspace-form-actions">
              <Button type="button" disabled={savingSchedule} onClick={() => void applyScheduleStartDate()}>
                {savingSchedule ? 'Đang cập nhật…' : 'Xác nhận cập nhật'}
              </Button>
              <Button type="button" variant="outline" disabled={savingSchedule} onClick={() => setConfirmingSchedule(false)}>
                Hủy
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      )}
    </>
  );
}
