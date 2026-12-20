'use client';

import { useTablePage } from '@/components/ui/table-pagination';
import { TableCard } from '@/components/ui/table-card';
import { zodResolver } from '@hookform/resolvers/zod';
import { blockCreateSchema, type Block, type BlockCreate } from '@jkp/contracts';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button, ButtonLink } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, apiMessage } from '@/lib/api';
import { blockCatalogPath } from '@/lib/blocking';
import { matchesSearch } from '@/lib/search';

const blockFields = [
  ['code', 'Mã khối'], ['name', 'Tên khối'], ['description', 'Mô tả'],
] as const;

function BlockEditorRow({ block, onSaved, onCancel }: {
  block?: Block; onSaved: (saved: Block) => void; onCancel: () => void;
}) {
  const formId = useId();
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<BlockCreate>({
    resolver: zodResolver(blockCreateSchema),
    defaultValues: { code: block?.code ?? '', name: block?.name ?? '', description: block?.description ?? '' },
  });

  async function save(input: BlockCreate) {
    try {
      const saved = await api<Block>(block ? `${blockCatalogPath}/${block.id}` : blockCatalogPath, {
        method: block ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      });
      onSaved(saved);
    } catch (failure) {
      setError('root', { message: apiMessage(failure) });
    }
  }

  return <tr className="bg-teal-50/50" onKeyDown={event => {
    if (event.key === 'Escape' && !isSubmitting) onCancel();
  }}>
    {blockFields.map(([name, label]) => {
      const errorId = errors[name] ? `${formId}-${name}` : undefined;
      const props = {
        ...register(name), form: formId, disabled: isSubmitting, className: 'form-input min-w-0',
        'aria-label': label, 'aria-invalid': Boolean(errors[name]), 'aria-describedby': errorId, placeholder: label,
      };
      return <td key={name} className="px-3 py-2 align-top">
        {name === 'description' ? <textarea {...props} rows={2} /> : (
          <input {...props} autoFocus={name === 'code'} maxLength={name === 'code' ? 64 : undefined} />
        )}
        {errors[name]?.message && <p id={errorId} role="alert" className="mt-1 text-xs text-red-700">{errors[name]?.message}</p>}
        {name === 'description' && <form id={formId} noValidate onSubmit={handleSubmit(save)} className="mt-2 space-y-2">
          {errors.root?.message && <p role="alert" className="text-xs text-red-700">{errors.root.message}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-8 px-2.5 py-1" disabled={isSubmitting} onClick={onCancel}>Hủy</Button>
            <Button type="submit" className="min-h-8 px-2.5 py-1" disabled={isSubmitting}>{isSubmitting ? 'Đang lưu…' : 'Lưu'}</Button>
          </div>
        </form>}
      </td>;
    })}
  </tr>;
}

export function BlockCatalog({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const [blocks, setBlocks] = useState<Block[]>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [editor, setEditor] = useState<{ block?: Block }>();
  const [menu, setMenu] = useState<{ block: Block; x: number; y: number; row: HTMLTableRowElement }>();
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoadFailed(false);
    try {
      const items = await api<Block[]>(blockCatalogPath, { signal });
      if (!signal?.aborted) setBlocks(items);
    } catch (failure) {
      if (!signal?.aborted) {
        setLoadFailed(true);
        toast.error(apiMessage(failure));
      }
    }
  }, [toast]);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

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

  const canChange = canWrite && !editor && !deleting;
  const filtered = blocks?.filter(block => block.id === editor?.block?.id ||
    matchesSearch(`${block.code} ${block.name} ${block.description ?? ''}`, query));

  const page = useTablePage(filtered ?? [], { resetKey: query, label: 'khối', pending: !!editor });

  function openEditor(block?: Block) {
    if (!canChange) return;
    setMenu(undefined);
    setEditor({ block });
  }

  function saved(block: Block) {
    const previousId = editor?.block?.id;
    setBlocks(previous => [...(previous ?? []).filter(item => item.id !== block.id), block]
      .sort((a, b) => a.code.localeCompare(b.code)));
    setEditor(undefined);
    setQuery('');
    toast.success(previousId ? `Đã cập nhật khối ${block.code}.` : `Đã tạo khối ${block.code}.`);
  }

  async function deleteBlock(block: Block) {
    if (!canChange) return;
    setMenu(undefined);
    if (!window.confirm(`Xóa khối ${block.code} khỏi danh mục?`)) {
      menu?.row.focus({ preventScroll: true });
      return;
    }
    setDeleting(true);
    try {
      await api<void>(`${blockCatalogPath}/${block.id}`, { method: 'DELETE' });
      setBlocks(previous => previous?.filter(item => item.id !== block.id));
      toast.success(`Đã xóa khối ${block.code}.`);
    } catch (failure) {
      toast.error(apiMessage(failure));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="workspace-page">
      <header className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Danh mục khối</h1>
          {blocks && <input aria-label="Tìm trong danh mục khối" placeholder="Tìm mã hoặc tên khối"
        className="form-input max-w-sm" value={query} onChange={event => setQuery(event.target.value)} />}
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/blocking" variant="outline">Thiết lập Blocking</ButtonLink>
          {canWrite && blocks && <Button disabled={!canChange} onClick={() => openEditor()}>
            <Plus size={17} aria-hidden="true" /> Tạo khối
          </Button>}
        </div>
      </header>
      {loadFailed && !blocks && <div><Button variant="outline" onClick={() => void load()}>Thử lại</Button></div>}
      {!blocks && !loadFailed && <p role="status" className="text-sm text-slate-600">Đang tải danh mục…</p>}
      {filtered && <TableCard count={filtered.length} compact pagination={page.footer}>
        <div className="table-wrap"
          role="region" aria-label="Danh sách khối" tabIndex={0} onDoubleClick={event => {
            if (event.target === event.currentTarget) openEditor();
          }}>
          <table className="d-table w-full min-w-[28rem] table-fixed text-left text-sm">
            <thead className="bg-slate-50 text-slate-700">
              <tr><th scope="col" className="w-1/4 px-4 py-3">Mã khối</th>
                <th scope="col" className="w-1/3 px-4 py-3">Tên khối</th>
                <th scope="col" className="px-4 py-3">Mô tả</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {page.rows.map(block => editor?.block?.id === block.id ? (
                <BlockEditorRow key={block.id} block={block} onSaved={saved} onCancel={() => setEditor(undefined)} />
              ) : <tr key={block.id} tabIndex={canChange ? 0 : undefined} aria-haspopup={canChange ? 'menu' : undefined}
                className={canChange ? 'cursor-default hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700' : undefined}
                onDoubleClick={() => openEditor(block)} onContextMenu={event => {
                  if (!canChange) return;
                  event.preventDefault();
                  setMenu({ block, x: event.clientX, y: event.clientY, row: event.currentTarget });
                }} onKeyDown={event => {
                  if (!canChange) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    openEditor(block);
                  } else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                    event.preventDefault();
                    const row = event.currentTarget;
                    const bounds = row.getBoundingClientRect();
                    setMenu({ block, x: bounds.left, y: bounds.bottom, row });
                  }
                }}>
                <td className="break-all px-4 py-3 font-mono text-xs font-medium text-teal-900"><span className="badge badge-cyan badge-mono">{block.code}</span></td>
                <td className="wrap-break-word px-4 py-3 font-bold">{block.name}</td>
                <td className="wrap-break-word px-4 py-3 text-slate-600">{block.description || '—'}</td>
              </tr>)}
              {editor && !editor.block && <BlockEditorRow onSaved={saved} onCancel={() => setEditor(undefined)} />}
              {(!editor && filtered.length === 0) && <tr><td colSpan={3}
                className={`h-14 px-4 py-5 text-slate-600 ${canChange ? 'cursor-text hover:bg-teal-50' : ''}`}
                onDoubleClick={canChange ? () => openEditor() : undefined}>
                {!filtered.length && (blocks?.length ? 'Không tìm thấy khối phù hợp.' : 'Chưa có khối nào.')}
              </td></tr>}
            </tbody>
          </table>
        </div>
      </TableCard>}
      {menu && <div ref={menuRef} role="menu" aria-label={`Thao tác cho khối ${menu.block.code}`}
        className="fixed z-50 w-32 rounded-md border border-slate-200 bg-white p-1 shadow-lg"
        style={{ left: `clamp(0px, ${menu.x}px, calc(100vw - 8rem))`, top: `clamp(0px, ${menu.y}px, calc(100vh - 6rem))` }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setMenu(undefined); }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            menu.row.focus({ preventScroll: true });
            setMenu(undefined);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const items = event.currentTarget.querySelectorAll('button');
            (document.activeElement === items[0] ? items[1] : items[0])?.focus();
          }
        }}>
        <button type="button" role="menuitem" onClick={() => openEditor(menu.block)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100 focus:bg-slate-100">
          <Pencil size={15} aria-hidden="true" /> Edit
        </button>
        <button type="button" role="menuitem" onClick={() => void deleteBlock(menu.block)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-red-700 hover:bg-red-50 focus:bg-red-50">
          <Trash2 size={15} aria-hidden="true" /> Delete
        </button>
      </div>}
    </section>
  );
}
