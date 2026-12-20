'use client';

import {
  COMPLETED_EARLY_STATUS,
  trackingStatusColors,
  trackingStatusCreateSchema,
  type TrackingStatusColor,
  type TrackingStatusDto,
} from '@jkp/contracts';
import { Check, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { deletePlan, getStatusColorPreset, savePlan, statusColorPresets } from '@/lib/action-management';
import { apiMessage } from '@/lib/api';

export function StatusManagerDialog({
  statuses,
  onCreated,
  onUpdated,
  onDeleted,
  onClose,
}: {
  statuses: TrackingStatusDto[];
  onCreated: (created: TrackingStatusDto) => void;
  onUpdated: (previousCode: string, updated: TrackingStatusDto) => void;
  onDeleted: (deleted: TrackingStatusDto) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [editing, setEditing] = useState<TrackingStatusDto | null>(null);
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState<TrackingStatusColor>('emerald');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function startCreate() {
    setEditing(null);
    setCode('');
    setLabel('');
    setColor('teal');
  }

  function startEdit(status: TrackingStatusDto) {
    setEditing(status);
    setCode(status.code);
    setLabel(status.label);
    setColor(status.color);
    setConfirmDeleteId(null);
  }

  async function handleSubmit() {
    const parsed = trackingStatusCreateSchema.safeParse({
      code: code.trim(),
      label: label.trim() || code.trim(),
      color,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Dữ liệu trạng thái không hợp lệ.');
      return;
    }

    setSaving(true);
    try {
      if (editing) {
        const previousCode = editing.code;
        const updated = await savePlan<TrackingStatusDto>(
          `/plan-tracking/statuses/${editing.id}`,
          'PATCH',
          parsed.data,
        );
        onUpdated(previousCode, updated);
        toast.success(`Đã cập nhật trạng thái "${updated.code}".`);
        startCreate();
      } else {
        const created = await savePlan<TrackingStatusDto>(
          '/plan-tracking/statuses',
          'POST',
          parsed.data,
        );
        onCreated(created);
        toast.success(`Đã tạo trạng thái "${created.code}".`);
        startCreate();
      }
    } catch (error) {
      toast.error(apiMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(status: TrackingStatusDto) {
    setDeletingId(status.id);
    try {
      await deletePlan<{ id: string }>(`/plan-tracking/statuses/${status.id}`);
      onDeleted(status);
      if (editing?.id === status.id) startCreate();
      setConfirmDeleteId(null);
      toast.success(`Đã xóa trạng thái "${status.code}".`);
    } catch (error) {
      toast.error(apiMessage(error));
    } finally {
      setDeletingId(null);
    }
  }

  const previewPreset = getStatusColorPreset(color);

  return (
    <WorkspaceDialog title="Quản lý trạng thái đánh dấu" size="lg" onClose={() => !saving && !deletingId && onClose()}>
      <div className="space-y-4">
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-900">
              {editing ? `Sửa trạng thái "${editing.code}"` : 'Tạo trạng thái mới'}
            </p>
            {editing && (
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-800 hover:underline"
              >
                <Plus size={12} aria-hidden="true" /> Chuyển sang tạo mới
              </button>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700">Mã hiển thị trong ô</span>
              <input
                type="text"
                value={code}
                disabled={saving}
                maxLength={40}
                placeholder="VD: FINISHED, PARTIAL, SKIP…"
                onChange={event => setCode(event.target.value)}
                className="form-input py-1.5 text-xs"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700">Tên mô tả</span>
              <input
                type="text"
                value={label}
                disabled={saving}
                maxLength={60}
                placeholder="VD: Hoàn thành, Bỏ qua…"
                onChange={event => setLabel(event.target.value)}
                className="form-input py-1.5 text-xs"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Chọn màu sắc</span>
              <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${previewPreset.pill}`}>
                <span className={`size-1.5 rounded-full ${previewPreset.dot}`} aria-hidden="true" />
                {code.trim() || 'PREVIEW'} {label.trim() ? `· ${label.trim()}` : ''}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
              {trackingStatusColors.map(colorKey => {
                const preset = statusColorPresets[colorKey];
                const selected = color === colorKey;
                return (
                  <button
                    key={colorKey}
                    type="button"
                    title={preset.name}
                    aria-label={`Màu ${preset.name}`}
                    aria-pressed={selected}
                    onClick={() => setColor(colorKey)}
                    style={{ backgroundColor: preset.swatch }}
                    className={`grid h-7 w-full place-items-center rounded-md border-2 text-white transition-transform ${
                      selected ? 'scale-105 border-slate-900 shadow-sm' : 'border-transparent hover:scale-105'
                    }`}
                  >
                    {selected && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <Button
              type="button"
              disabled={saving || !code.trim()}
              onClick={() => void handleSubmit()}
              className="min-h-8 px-3 py-1 text-xs"
            >
              {saving ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm trạng thái'}
            </Button>
            {editing && (
              <Button type="button" variant="outline" disabled={saving} onClick={startCreate} className="min-h-8 px-2.5 py-1 text-xs">
                Hủy sửa
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-slate-700">Danh sách trạng thái ({statuses.length})</p>
          {statuses.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center text-xs text-slate-500">
              Chưa có trạng thái nào. Hãy thêm trạng thái đầu tiên ở trên.
            </p>
          ) : (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
              {statuses.map(status => {
                const preset = getStatusColorPreset(status.color);
                const confirming = confirmDeleteId === status.id;
                const isSystemStatus = status.code === COMPLETED_EARLY_STATUS;
                return (
                  <li key={status.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-bold ${preset.pill}`}>
                        <span className={`size-1.5 rounded-full ${preset.dot}`} aria-hidden="true" />
                        {status.code}
                      </span>
                      <span className="text-slate-700">{status.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {isSystemStatus ? (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          <Lock size={11} aria-hidden="true" /> Hệ thống
                        </span>
                      ) : confirming ? (
                        <>
                          <span className="text-[11px] font-medium text-red-700">Xóa cả các ô đã đánh dấu?</span>
                          <Button
                            type="button"
                            disabled={deletingId === status.id}
                            onClick={() => void handleDelete(status)}
                            className="min-h-7 bg-red-700 px-2 py-0.5 text-[11px] hover:bg-red-800"
                          >
                            {deletingId === status.id ? 'Đang xóa…' : 'Xóa'}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={deletingId === status.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-7 px-2 py-0.5 text-[11px]"
                          >
                            Hủy
                          </Button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            title="Sửa trạng thái"
                            aria-label={`Sửa ${status.code}`}
                            onClick={() => startEdit(status)}
                            className="grid size-7 place-items-center rounded-md border border-slate-200 text-slate-600 hover:border-teal-600 hover:text-teal-800"
                          >
                            <Pencil size={12} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Xóa trạng thái"
                            aria-label={`Xóa ${status.code}`}
                            onClick={() => setConfirmDeleteId(status.id)}
                            className="grid size-7 place-items-center rounded-md border border-slate-200 text-red-600 hover:border-red-300 hover:bg-red-50"
                          >
                            <Trash2 size={12} aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </WorkspaceDialog>
  );
}
