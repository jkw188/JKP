'use client';

import { blockCreateSchema, type Block } from '@jkp/contracts';
import { Check, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { api, apiMessage } from '@/lib/api';
import { matchesSearch } from '@/lib/search';

export function BlockMultiPickerDialog({
  actionName,
  blocks,
  selectedBlockIds,
  canCreateBlock,
  onBlockCreated,
  onSave,
  onClose,
}: {
  actionName: string;
  blocks: Block[];
  selectedBlockIds: string[];
  canCreateBlock: boolean;
  onBlockCreated: (block: Block) => void;
  onSave: (blockIds: string[]) => Promise<void>;
  onClose: () => void;
}) {
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>(selectedBlockIds);
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const [creating, setCreating] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creatingBusy, setCreatingBusy] = useState(false);

  const filteredBlocks = useMemo(() => {
    const q = query.trim();
    if (!q) return blocks;
    return blocks.filter(block => matchesSearch(`${block.code} ${block.name} ${block.description ?? ''}`, q));
  }, [blocks, query]);

  function toggleBlock(blockId: string) {
    setSelected(current =>
      current.includes(blockId)
        ? current.filter(id => id !== blockId)
        : [...current, blockId],
    );
  }

  async function handleCreateBlock() {
    const parsed = blockCreateSchema.safeParse({
      code: newCode,
      name: newName || newCode,
      description: newDescription,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Dữ liệu Block không hợp lệ.');
      return;
    }
    setCreatingBusy(true);
    try {
      const created = await api<Block>('/blocking/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      onBlockCreated(created);
      setSelected(current => (current.includes(created.id) ? current : [...current, created.id]));
      setNewCode('');
      setNewName('');
      setNewDescription('');
      setCreating(false);
      toast.success(`Đã tạo Block "${created.code}" trong danh mục khối.`);
    } catch (error) {
      toast.error(apiMessage(error));
    } finally {
      setCreatingBusy(false);
    }
  }

  async function handleSubmit() {
    setSaving(true);
    try {
      await onSave(selected);
    } finally {
      setSaving(false);
    }
  }

  return (
    <WorkspaceDialog title={`Chọn Block cho "${actionName}"`} size="lg" onClose={() => !saving && onClose()}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1">
            <Search size={14} aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Tìm mã hoặc tên Block…"
              className="form-input py-1.5 pl-8 text-sm"
            />
          </div>
          {canCreateBlock && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreating(open => !open)}
              className="min-h-9 px-3 py-1.5 text-xs"
            >
              <Plus size={14} aria-hidden="true" />
              {creating ? 'Đóng form tạo' : 'Thêm Block mới'}
            </Button>
          )}
        </div>

        {creating && canCreateBlock && (
          <div className="space-y-2.5 rounded-lg border border-teal-200 bg-teal-50/50 p-3">
            <p className="text-xs font-semibold text-teal-900">Tạo Block mới (đồng bộ với Danh mục khối)</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={newCode}
                onChange={event => setNewCode(event.target.value.toUpperCase())}
                placeholder="Mã Block (VD: HEALTH, TECH_WORK)"
                disabled={creatingBusy}
                className="form-input py-1.5 text-xs"
              />
              <input
                type="text"
                value={newName}
                onChange={event => setNewName(event.target.value)}
                placeholder="Tên hiển thị (mặc định theo mã)"
                disabled={creatingBusy}
                className="form-input py-1.5 text-xs"
              />
            </div>
            <input
              type="text"
              value={newDescription}
              onChange={event => setNewDescription(event.target.value)}
              placeholder="Mô tả (tùy chọn)"
              disabled={creatingBusy}
              className="form-input py-1.5 text-xs"
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                disabled={creatingBusy || !newCode.trim()}
                onClick={() => void handleCreateBlock()}
                className="min-h-8 px-3 py-1 text-xs"
              >
                {creatingBusy ? 'Đang tạo…' : 'Lưu Block mới'}
              </Button>
              <Button type="button" variant="outline" disabled={creatingBusy} onClick={() => setCreating(false)} className="min-h-8 px-2.5 py-1 text-xs">
                Hủy
              </Button>
            </div>
          </div>
        )}

        <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
          {filteredBlocks.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              {blocks.length === 0 ? 'Chưa có Block nào trong Danh mục khối.' : 'Không tìm thấy Block phù hợp.'}
            </p>
          ) : (
            filteredBlocks.map(block => {
              const checked = selected.includes(block.id);
              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={() => toggleBlock(block.id)}
                  className={`flex w-full items-center gap-3 px-3 py-2 text-left text-xs transition-colors ${
                    checked ? 'bg-teal-50/80 text-teal-950' : 'bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`grid size-4 shrink-0 place-items-center rounded border ${
                      checked ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check size={11} aria-hidden="true" />}
                  </span>
                  <span className="font-mono text-xs font-bold text-teal-900">{block.code}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700">{block.name}</span>
                  {block.description && (
                    <span className="hidden max-w-44 truncate text-[11px] text-slate-500 sm:inline">
                      {block.description}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>Đã chọn: <strong>{selected.length}</strong> Block</span>
          {selected.length > 0 && (
            <button type="button" onClick={() => setSelected([])} className="font-medium text-red-700 hover:underline">
              Bỏ chọn tất cả
            </button>
          )}
        </div>

        <div className="workspace-form-actions">
          <Button type="button" disabled={saving} onClick={() => void handleSubmit()}>
            {saving ? 'Đang lưu…' : 'Lưu Block'}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Hủy
          </Button>
        </div>
      </div>
    </WorkspaceDialog>
  );
}
