'use client';

import type { Block } from '@jkp/contracts';
import { Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BlockForm } from '@/components/block-form';
import { Button } from '@/components/ui/button';
import { matchesSearch } from '@/lib/search';

type BlockOption = Pick<Block, 'code' | 'name' | 'description'>;

export function BlockPicker({ blocks, selected, onPick, onCreate, onClose }: {
  blocks: BlockOption[];
  selected: string;
  onPick: (block: BlockOption) => void;
  onCreate?: (block: Block) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const results = blocks.filter(block => matchesSearch(`${block.code} ${block.name} ${block.description ?? ''}`, query));

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="block-picker-title"
      className="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/45">
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <h2 id="block-picker-title" className="text-base font-semibold text-slate-900">{creating ? 'Tạo khối mới' : 'Chọn khối'}</h2>
          <button type="button" aria-label="Đóng"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
            onClick={() => dialog.current?.close()}><X size={16} aria-hidden="true" /></button>
        </div>
        {creating && onCreate ? <BlockForm onCreated={block => {
          dialog.current?.close();
          onCreate(block);
        }} onCancel={() => setCreating(false)} /> : (
          <>
            <div className="flex flex-wrap gap-2">
              <label className="relative min-w-44 flex-1">
                <Search size={17} className="absolute left-3 top-3 text-slate-500" aria-hidden="true" />
                <input autoFocus value={query} onChange={event => setQuery(event.target.value)}
                  aria-label="Tìm mã hoặc tên khối" placeholder="Tìm mã hoặc tên khối" className="form-input pl-9" />
              </label>
              {onCreate && <Button type="button" variant="outline" onClick={() => setCreating(true)}>
                <Plus size={17} aria-hidden="true" /> Tạo khối
              </Button>}
            </div>
            <ul className="grid max-h-[65vh] gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
              {results.map(block => (
                <li key={block.code}>
                  <button type="button" aria-pressed={block.code === selected}
                    className="flex h-full w-full cursor-pointer flex-col items-start gap-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-sm shadow-xs transition-all hover:border-teal-300 hover:bg-teal-50/50 focus-visible:outline-2 focus-visible:outline-teal-700 aria-pressed:border-teal-600 aria-pressed:bg-teal-50 aria-pressed:ring-1 aria-pressed:ring-teal-200"
                    onClick={() => {
                      dialog.current?.close();
                      onPick(block);
                    }}>
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="min-w-0 break-words font-semibold text-slate-900">{block.name}</span>
                      <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium text-slate-700">{block.code}</span>
                    </div>
                    {block.description && <span className="block break-words text-xs text-slate-600">{block.description}</span>}
                  </button>
                </li>
              ))}
              {!results.length && <li className="px-3 py-4 text-sm text-slate-600 sm:col-span-2">
                {blocks.length ? 'Không tìm thấy khối phù hợp.' : 'Danh mục chưa có khối.'}
              </li>}
            </ul>
          </>
        )}
      </div>
    </dialog>
  );
}
