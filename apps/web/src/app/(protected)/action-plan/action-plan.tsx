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
  type PlanScheduleDto,
} from '@jkp/contracts';
import {
  CalendarDays,
  Download,
  FileText,
  Pencil,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { PlanSheetTabs } from '@/components/plan-sheet-tabs';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import {
  getFieldColor,
  periodColumnHeaders,
  periodColumnOrder,
  savePlan,
} from '@/lib/action-management';
import { ApiError, apiMessage } from '@/lib/api';
import { matchesSearch } from '@/lib/search';
import { ActionForm, FieldForm, GoalForm } from './plan-forms';

type Editor =
  | { kind: 'field'; item?: ActionFieldDto }
  | { kind: 'goal'; item?: ActionGoalDto; defaultFieldId?: string }
  | { kind: 'action'; item?: ActionDto; defaultFieldId?: string; defaultGoalId?: string | null };

interface FieldRowGroup {
  field: ActionFieldDto;
  colorIndex: number;
  goalGroups: Array<{
    goal: ActionGoalDto | null;
    actions: ActionDto[];
  }>;
  totalRows: number;
}

function upsert<T extends { id: string; name: string }>(items: T[], saved: T) {
  return [...items.filter(item => item.id !== saved.id), saved]
    .sort((first, second) => first.name.localeCompare(second.name, 'vi'));
}

export function ActionPlan({
  initialPlan,
  initialSchedule,
  canWrite,
  canReadLogs,
  canWriteLogs,
}: {
  initialPlan: ActionPlanDto;
  initialSchedule: PlanScheduleDto;
  canWrite: boolean;
  canReadLogs: boolean;
  canWriteLogs: boolean;
}) {
  const router = useRouter();
  const [plan, setPlan] = useState(initialPlan);
  const [schedule, setSchedule] = useState(initialSchedule);
  const [startDateDraft, setStartDateDraft] = useState(initialSchedule.startDate ?? applicationDate());
  const [confirmingSchedule, setConfirmingSchedule] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [editor, setEditor] = useState<Editor | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [busyImport, setBusyImport] = useState(false);
  const [busyDownload, setBusyDownload] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const previewEndDate = useMemo(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateDraft)) return null;
    try {
      return computeThreeYearEndDate(startDateDraft);
    } catch {
      return null;
    }
  }, [startDateDraft]);

  const scheduleChanged = Boolean(startDateDraft && startDateDraft !== schedule.startDate);

  const groups = useMemo<FieldRowGroup[]>(() => {
    const query = searchQuery.trim();
    const fieldIndexById = new Map(plan.fields.map((field, index) => [field.id, index]));

    return plan.fields
      .filter(field => !selectedFieldId || field.id === selectedFieldId)
      .map(field => {
        const fieldGoals = plan.goals.filter(goal => goal.fieldId === field.id);
        const fieldActions = plan.actions.filter(action => action.fieldId === field.id);

        const matchesAction = (action: ActionDto, goalName: string) => {
          if (!query) return true;
          const haystack = [
            field.name,
            goalName,
            action.name,
            action.blockLabel ?? '',
            action.note ?? '',
            ...Object.values(action.targets).filter((value): value is string => Boolean(value)),
          ].join(' ');
          return matchesSearch(haystack, query);
        };

        const goalGroups: Array<{ goal: ActionGoalDto | null; actions: ActionDto[] }> = [];

        for (const goal of fieldGoals) {
          const goalActions = fieldActions
            .filter(action => action.goalId === goal.id)
            .filter(action => matchesAction(action, goal.name));
          if (goalActions.length > 0 || (!query && fieldActions.every(action => action.goalId !== goal.id))) {
            goalGroups.push({ goal, actions: goalActions });
          } else if (query && matchesSearch(`${field.name} ${goal.name}`, query) && goalActions.length === 0) {
            goalGroups.push({ goal, actions: [] });
          }
        }

        const ungroupedActions = fieldActions
          .filter(action => !action.goalId)
          .filter(action => matchesAction(action, ''));
        if (ungroupedActions.length > 0) {
          goalGroups.push({ goal: null, actions: ungroupedActions });
        }

        if (goalGroups.length === 0 && (!query || matchesSearch(field.name, query))) {
          goalGroups.push({ goal: null, actions: [] });
        }

        const totalRows = goalGroups.reduce((sum, group) => sum + Math.max(group.actions.length, 1), 0);
        return {
          field,
          colorIndex: fieldIndexById.get(field.id) ?? 0,
          goalGroups,
          totalRows,
        };
      })
      .filter(group => group.goalGroups.length > 0);
  }, [plan, searchQuery, selectedFieldId]);

  function begin(next: Editor) {
    setNotice('');
    setErrorMessage('');
    setEditor(next);
  }

  function finish(message: string) {
    setEditor(null);
    setNotice(message);
  }

  async function applyScheduleStartDate() {
    if (!startDateDraft || !canWrite) return;
    setSavingSchedule(true);
    setNotice('');
    setErrorMessage('');
    try {
      const updated = await savePlan<PlanScheduleDto>('/plan-periods/schedule', 'PUT', {
        startDate: startDateDraft,
      });
      setSchedule(updated);
      setConfirmingSchedule(false);
      setNotice(
        `Đã thiết lập kế hoạch 3 năm từ ${formatCalendarDateVn(updated.startDate!)} đến ${formatCalendarDateVn(updated.endDate!)} ` +
        `(${updated.counts.DAY} ngày, ${updated.counts.WEEK} tuần, ${updated.counts.MONTH} tháng, ${updated.counts.QUARTER} quý, ${updated.counts.YEAR} năm).`,
      );
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setConfirmingSchedule(false);
      setErrorMessage(apiMessage(error));
    } finally {
      setSavingSchedule(false);
    }
  }

  function requestScheduleSave() {
    if (!startDateDraft || !previewEndDate) {
      setErrorMessage('Chọn ngày bắt đầu hợp lệ.');
      return;
    }
    if (schedule.startDate && schedule.startDate !== startDateDraft) {
      setConfirmingSchedule(true);
      return;
    }
    void applyScheduleStartDate();
  }

  async function handleDownloadTemplate() {
    setBusyDownload(true);
    setErrorMessage('');
    try {
      const { downloadActionPlanWorkbook } = await import('@/lib/action-plan-workbook');
      await downloadActionPlanWorkbook(plan);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tải tệp mẫu Excel.');
    } finally {
      setBusyDownload(false);
    }
  }

  async function handleImportExcel(file?: File) {
    if (!file || !canWrite) return;
    setBusyImport(true);
    setNotice('');
    setErrorMessage('');
    try {
      const { readActionPlanWorkbook } = await import('@/lib/action-plan-workbook');
      const items = await readActionPlanWorkbook(file);
      const result = await savePlan<ActionPlanImportResultDto>('/action-plan/import', 'POST', { items });
      setPlan(result.plan);
      const { fieldsCreated, goalsCreated, actionsCreated, actionsUpdated } = result.summary;
      setNotice(
        `Đã nhập Excel thành công: +${fieldsCreated} lĩnh vực, +${goalsCreated} mục tiêu, ` +
        `+${actionsCreated} Action mới, cập nhật ${actionsUpdated} Action.`,
      );
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/login');
        return;
      }
      setErrorMessage(error instanceof Error ? error.message : apiMessage(error));
    } finally {
      setBusyImport(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  const editable = canWrite && !editor;
  const cancel = () => setEditor(null);

  return (
    <>
      <PlanSheetTabs active="ACTION_PLAN" schedule={schedule} />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <CalendarDays size={16} aria-hidden="true" className="text-teal-700" />
              <span>Ngày bắt đầu kế hoạch 3 năm</span>
            </div>
            <input
              type="date"
              aria-label="Ngày bắt đầu kế hoạch 3 năm"
              value={startDateDraft}
              disabled={!canWrite || savingSchedule}
              onChange={event => setStartDateDraft(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
            />
            {previewEndDate && (
              <span className="text-xs text-slate-600">
                → Kết thúc: <strong className="text-slate-900">{formatCalendarDateVn(previewEndDate)}</strong> (3 năm)
              </span>
            )}
            {canWrite && (
              <Button
                type="button"
                variant={schedule.startDate && !scheduleChanged ? 'outline' : 'primary'}
                disabled={savingSchedule || !previewEndDate || (Boolean(schedule.startDate) && !scheduleChanged)}
                onClick={requestScheduleSave}
                className="min-h-8 px-3 py-1.5 text-xs"
              >
                {savingSchedule
                  ? 'Đang tạo lịch…'
                  : schedule.startDate
                    ? 'Cập nhật ngày bắt đầu'
                    : 'Tạo lịch 3 năm'}
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700">
              {plan.fields.length} lĩnh vực
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700">
              {plan.goals.length} mục tiêu
            </span>
            <span className="rounded-md bg-indigo-50 px-2 py-1 font-semibold text-indigo-900">
              {plan.actions.length} Action
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search size={15} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Tìm lĩnh vực, action, block…"
                aria-label="Tìm trong Action Plan"
                className="w-56 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-sm outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
              />
            </div>
            <select
              aria-label="Lọc theo lĩnh vực"
              value={selectedFieldId}
              onChange={event => setSelectedFieldId(event.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100"
            >
              <option value="">Tất cả lĩnh vực</option>
              {plan.fields.map(field => (
                <option key={field.id} value={field.id}>{field.name}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busyDownload}
              onClick={() => void handleDownloadTemplate()}
              className="min-h-8 px-3 py-1.5 text-xs"
            >
              <Download size={14} aria-hidden="true" />
              {busyDownload ? 'Đang tạo…' : 'Tải mẫu Excel'}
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
                  className="min-h-8 px-3 py-1.5 text-xs"
                >
                  <Upload size={14} aria-hidden="true" />
                  {busyImport ? 'Đang nhập…' : 'Import Excel'}
                </Button>
                <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-slate-200" />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!editable}
                  onClick={() => begin({ kind: 'field' })}
                  className="min-h-8 px-2.5 py-1.5 text-xs"
                >
                  <Plus size={14} aria-hidden="true" /> Lĩnh vực
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!editable || plan.fields.length === 0}
                  onClick={() => begin({ kind: 'goal' })}
                  className="min-h-8 px-2.5 py-1.5 text-xs"
                >
                  <Plus size={14} aria-hidden="true" /> Mục tiêu
                </Button>
                <Button
                  type="button"
                  disabled={!editable || plan.fields.length === 0}
                  onClick={() => begin({ kind: 'action' })}
                  className="min-h-8 px-3 py-1.5 text-xs"
                >
                  <Plus size={14} aria-hidden="true" /> Thêm Action
                </Button>
              </>
            )}
          </div>
        </div>

        {notice && (
          <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-medium text-teal-900">
            {notice}
          </p>
        )}
        {errorMessage && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {errorMessage}
          </p>
        )}
      </div>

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
              Hệ thống sẽ tạo lại toàn bộ lịch Daily, Weekly, Monthly, Quarterly, Yearly và Triennially theo mốc mới.
              Các trạng thái đã đánh dấu ở những ngày/tháng trùng mốc vẫn được giữ nguyên; các kỳ nằm ngoài chu kỳ mới sẽ bị xóa.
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

      {editor?.kind === 'field' && (
        <FieldForm
          item={editor.item}
          onCancel={cancel}
          onSave={item => {
            setPlan(current => ({ ...current, fields: upsert(current.fields, item) }));
            finish(`Đã lưu lĩnh vực "${item.name}".`);
          }}
          onDelete={id => {
            setPlan(current => ({
              fields: current.fields.filter(field => field.id !== id),
              goals: current.goals.filter(goal => goal.fieldId !== id),
              actions: current.actions.filter(action => action.fieldId !== id),
            }));
            finish('Đã xóa lĩnh vực.');
          }}
        />
      )}
      {editor?.kind === 'goal' && (
        <GoalForm
          item={editor.item}
          fields={plan.fields}
          defaultFieldId={editor.defaultFieldId}
          onCancel={cancel}
          onSave={item => {
            setPlan(current => ({ ...current, goals: upsert(current.goals, item) }));
            finish('Đã lưu mục tiêu.');
          }}
          onDelete={id => {
            setPlan(current => ({
              ...current,
              goals: current.goals.filter(goal => goal.id !== id),
              actions: current.actions.map(action => action.goalId === id ? { ...action, goalId: null } : action),
            }));
            finish('Đã xóa mục tiêu.');
          }}
        />
      )}
      {editor?.kind === 'action' && (
        <ActionForm
          item={editor.item}
          fields={plan.fields}
          goals={plan.goals}
          defaultFieldId={editor.defaultFieldId}
          defaultGoalId={editor.defaultGoalId}
          onCancel={cancel}
          onSave={item => {
            setPlan(current => ({ ...current, actions: upsert(current.actions, item) }));
            finish(`Đã lưu Action "${item.name}".`);
          }}
          onDelete={id => {
            setPlan(current => ({
              ...current,
              actions: current.actions.filter(action => action.id !== id),
            }));
            finish('Đã xóa Action.');
          }}
        />
      )}

      <div
        className="workspace-panel rounded-xl border border-slate-200 bg-white"
        role="region"
        aria-label="Bảng Action Plan"
        tabIndex={0}
      >
        {plan.fields.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <p className="text-base font-semibold text-slate-900">Chưa có dữ liệu Action Plan</p>
            <p className="max-w-md text-sm text-slate-600">
              Bạn có thể tải file mẫu Excel rồi Import nhanh toàn bộ kế hoạch 3 năm, hoặc tạo từng Lĩnh vực, Mục tiêu và Action ngay tại đây.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => void handleDownloadTemplate()}>
                <Download size={15} aria-hidden="true" /> Tải mẫu Excel
              </Button>
              {canWrite && (
                <>
                  <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
                    <Upload size={15} aria-hidden="true" /> Import Excel
                  </Button>
                  <Button type="button" onClick={() => begin({ kind: 'field' })}>
                    <Plus size={15} aria-hidden="true" /> Thêm lĩnh vực đầu tiên
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : groups.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-600">
            Không tìm thấy Action phù hợp với bộ lọc hiện tại.
          </p>
        ) : (
          <table className="w-full min-w-[1440px] border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr>
                <th
                  rowSpan={2}
                  scope="col"
                  className="sticky left-0 top-0 z-30 w-44 min-w-40 border-b border-r border-indigo-700/60 bg-[#312E81] px-3 py-2.5 text-center font-bold text-white"
                >
                  Field
                </th>
                <th
                  rowSpan={2}
                  scope="col"
                  className="sticky top-0 z-20 w-60 min-w-52 border-b border-r border-indigo-700/60 bg-[#312E81] px-3 py-2.5 text-center font-bold text-white"
                >
                  GOAL
                </th>
                <th
                  rowSpan={2}
                  scope="col"
                  className="sticky top-0 z-20 w-52 min-w-44 border-b border-r border-indigo-500/70 bg-[#4F46E5] px-3 py-2.5 text-center font-bold text-white"
                >
                  ACTION
                </th>
                <th
                  colSpan={6}
                  scope="colgroup"
                  className="sticky top-0 z-20 border-b border-r border-indigo-700/60 bg-[#312E81] px-3 py-2 text-center font-bold text-white"
                >
                  Quantity / Quality (Estimate)
                </th>
                <th
                  rowSpan={2}
                  scope="col"
                  className="sticky top-0 z-20 w-64 min-w-52 border-b border-r border-indigo-700/60 bg-[#312E81] px-3 py-2.5 text-center font-bold text-white"
                >
                  NOTE
                </th>
                <th
                  rowSpan={2}
                  scope="col"
                  className="sticky top-0 z-20 w-36 min-w-32 border-b border-r border-slate-700 bg-[#18324D] px-3 py-2.5 text-center font-bold text-white"
                >
                  BLOCK
                </th>
                {(canWrite || canReadLogs) && (
                  <th
                    rowSpan={2}
                    scope="col"
                    className="sticky right-0 top-0 z-30 w-24 border-b border-slate-700 bg-[#18324D] px-2 py-2.5 text-center font-bold text-white"
                  >
                    Thao tác
                  </th>
                )}
              </tr>
              <tr>
                {periodColumnOrder.map(type => (
                  <th
                    key={type}
                    scope="col"
                    className="sticky top-[33px] z-20 min-w-36 border-b border-r border-indigo-500/70 bg-[#4F46E5] px-2.5 py-2 text-center font-bold text-white"
                  >
                    {periodColumnHeaders[type]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map(group => {
                const palette = getFieldColor(group.colorIndex);
                let fieldRendered = false;

                return group.goalGroups.map((goalGroup, goalIdx) => {
                  const rowItems: Array<ActionDto | null> = goalGroup.actions.length > 0 ? goalGroup.actions : [null];
                  const goalRowSpan = rowItems.length;

                  return rowItems.map((action, actionIdx) => {
                    const showFieldCell = !fieldRendered;
                    fieldRendered = true;
                    const showGoalCell = actionIdx === 0;
                    const rowKey = action
                      ? action.id
                      : `${group.field.id}-${goalGroup.goal?.id ?? 'empty'}-${goalIdx}`;

                    return (
                      <tr
                        key={rowKey}
                        id={action ? `action-${action.id}` : undefined}
                        className={`scroll-mt-24 ${palette.rowBg} transition-colors hover:brightness-[0.98]`}
                      >
                        {showFieldCell && (
                          <td
                            rowSpan={group.totalRows}
                            className={`sticky left-0 z-10 border-b border-r border-slate-300/80 ${palette.cellBg} px-3 py-2.5 align-middle font-bold text-slate-900`}
                          >
                            <div className="flex flex-col gap-1.5">
                              <span className="wrap-anywhere text-[13px] leading-snug">{group.field.name}</span>
                              {editable && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  <button
                                    type="button"
                                    aria-label={`Sửa lĩnh vực ${group.field.name}`}
                                    onClick={() => begin({ kind: 'field', item: group.field })}
                                    className="inline-flex items-center gap-1 rounded border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-teal-800"
                                  >
                                    <Pencil size={11} aria-hidden="true" /> Sửa
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Thêm Action vào ${group.field.name}`}
                                    onClick={() => begin({ kind: 'action', defaultFieldId: group.field.id })}
                                    className="inline-flex items-center gap-0.5 rounded border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-teal-800"
                                  >
                                    <Plus size={11} aria-hidden="true" /> Action
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        )}

                        {showGoalCell && (
                          <td
                            rowSpan={goalRowSpan}
                            className={`border-b border-r border-slate-300/80 ${palette.cellBg} px-3 py-2.5 align-middle text-slate-800`}
                          >
                            {goalGroup.goal ? (
                              <div className="flex flex-col gap-1.5">
                                <p className="whitespace-pre-line wrap-anywhere leading-relaxed">{goalGroup.goal.name}</p>
                                {editable && (
                                  <div>
                                    <button
                                      type="button"
                                      aria-label={`Sửa mục tiêu của ${group.field.name}`}
                                      onClick={() => begin({ kind: 'goal', item: goalGroup.goal! })}
                                      className="inline-flex items-center gap-1 rounded border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-teal-800"
                                    >
                                      <Pencil size={11} aria-hidden="true" /> Sửa goal
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="flex flex-col items-start gap-1 text-slate-400">
                                <span>—</span>
                                {editable && (
                                  <button
                                    type="button"
                                    onClick={() => begin({ kind: 'goal', defaultFieldId: group.field.id })}
                                    className="inline-flex items-center gap-0.5 rounded border border-slate-300/80 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-white hover:text-teal-800"
                                  >
                                    <Plus size={11} aria-hidden="true" /> Thêm goal
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        )}

                        {action ? (
                          <>
                            <td className="border-b border-r border-slate-200 px-3 py-2.5 align-middle font-semibold text-slate-900 wrap-anywhere">
                              {action.name}
                            </td>
                            {periodColumnOrder.map(type => (
                              <td
                                key={type}
                                className="border-b border-r border-slate-200 px-2.5 py-2.5 align-middle text-slate-800 whitespace-pre-line wrap-anywhere"
                              >
                                {action.targets[type] ?? <span className="text-slate-400">—</span>}
                              </td>
                            ))}
                            <td className="border-b border-r border-slate-200 px-2.5 py-2.5 align-middle text-slate-700 whitespace-pre-line wrap-anywhere">
                              {action.note ?? <span className="text-slate-400">—</span>}
                            </td>
                            <td className="border-b border-r border-slate-200 px-2.5 py-2.5 text-center align-middle">
                              {action.blockLabel ? (
                                <span className="inline-block rounded-md border border-slate-300/80 bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                                  {action.blockLabel}
                                </span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            {(canWrite || canReadLogs) && (
                              <td className={`sticky right-0 z-10 border-b border-slate-200 ${palette.rowBg} px-2 py-2 text-center align-middle`}>
                                <div className="inline-flex items-center justify-center gap-1">
                                  {editable && (
                                    <button
                                      type="button"
                                      title="Sửa Action"
                                      aria-label={`Sửa ${action.name}`}
                                      onClick={() => begin({ kind: 'action', item: action })}
                                      className="grid size-7 place-items-center rounded-md border border-slate-300 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-800"
                                    >
                                      <Pencil size={13} aria-hidden="true" />
                                    </button>
                                  )}
                                  {canReadLogs && (
                                    <Link
                                      href={canWriteLogs ? `/action-logs/new?actionId=${action.id}` : `/action-logs?actionId=${action.id}`}
                                      prefetch={false}
                                      title={canWriteLogs ? 'Ghi Action Log' : 'Xem Action Log'}
                                      aria-label={`Action Log của ${action.name}`}
                                      className="grid size-7 place-items-center rounded-md border border-slate-300 bg-white text-slate-700 hover:border-teal-600 hover:text-teal-800"
                                    >
                                      <FileText size={13} aria-hidden="true" />
                                    </Link>
                                  )}
                                </div>
                              </td>
                            )}
                          </>
                        ) : (
                          <td
                            colSpan={8 + (canWrite || canReadLogs ? 1 : 0)}
                            className="border-b border-slate-200 px-3 py-3 text-slate-500"
                          >
                            <div className="flex items-center gap-3">
                              <span>Chưa có Action trong nhóm này.</span>
                              {editable && (
                                <button
                                  type="button"
                                  onClick={() => begin({
                                    kind: 'action',
                                    defaultFieldId: group.field.id,
                                    defaultGoalId: goalGroup.goal?.id ?? null,
                                  })}
                                  className="inline-flex items-center gap-1 rounded-md border border-teal-700 bg-white px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50"
                                >
                                  <Plus size={12} aria-hidden="true" /> Thêm Action
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  });
                });
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
