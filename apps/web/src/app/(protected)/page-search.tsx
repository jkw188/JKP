'use client';

import { ArrowUpRight, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { matchesSearch } from '@/lib/search';

export type SearchPage = { href: string; label: string; keywords?: string };

export function PageSearch({ pages }: { pages: SearchPage[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const results = pages.filter(page => matchesSearch(`${page.label} ${page.keywords ?? ''} ${page.href}`, query));
  const active = Math.min(index, results.length - 1);

  function open() {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    input.current?.focus();
    input.current?.select();
  }

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || !event.ctrlKey || event.altKey || event.shiftKey ||
        event.key.toLowerCase() !== 'f') return;
      const current = document.querySelector('dialog[open]');
      if (current && current !== dialog.current) return;
      event.preventDefault();
      open();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!dialog.current?.open || active < 0) return;
    document.getElementById(`page-search-result-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!results.length || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((active + offset + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      dialog.current?.close();
      router.push(results[active].href);
    }
  }

  return (
    <>
      <button type="button" onClick={open} aria-haspopup="dialog" aria-keyshortcuts="Control+F"
        className="flex min-h-10 w-full max-w-xs items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-left text-sm text-slate-600 hover:border-teal-300 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700">
        <Search size={17} aria-hidden="true" />
        <span className="flex-1">Tìm trang</span>
        <kbd aria-hidden="true" className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-xs">Ctrl + F</kbd>
      </button>
      <dialog ref={dialog} aria-label="Tìm trang" onClose={() => { setQuery(''); setIndex(0); }}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/45">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5">
          <Search size={20} className="text-teal-800" aria-hidden="true" />
          <input ref={input} autoFocus value={query} onKeyDown={handleKey} onChange={event => {
            setQuery(event.target.value);
            setIndex(0);
          }} role="combobox" aria-expanded="true" aria-controls="page-search-results"
            aria-autocomplete="list" aria-activedescendant={active >= 0 ? `page-search-result-${active}` : undefined}
            aria-label="Tên trang" placeholder="Tìm theo tên trang…" className="min-w-0 flex-1 py-2 text-sm outline-none" />
          <button type="button" aria-label="Đóng tìm kiếm" onClick={() => dialog.current?.close()}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <ul id="page-search-results" aria-label="Trang phù hợp" role="listbox"
          className="grid max-h-[72vh] gap-2 overflow-y-auto p-3 sm:grid-cols-2">
          {results.map((page, position) => <li key={page.href} role="option"
            aria-selected={active === position} id={`page-search-result-${position}`}>
            <Link href={page.href} prefetch={false} tabIndex={-1} onNavigate={() => dialog.current?.close()}
              onMouseMove={() => { if (position !== active) setIndex(position); }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium shadow-xs transition-all ${
                active === position
                  ? 'border-teal-300 bg-teal-50 text-teal-950 ring-1 ring-teal-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-teal-200 hover:bg-slate-50 hover:text-slate-900'
              }`}>
              <span className="truncate">{page.label}</span>
              <span className={`grid size-6 shrink-0 place-items-center rounded-md ${
                active === position ? 'bg-teal-100 text-teal-800' : 'bg-slate-100 text-slate-500'
              }`}>
                <ArrowUpRight size={14} aria-hidden="true" />
              </span>
            </Link>
          </li>)}
        </ul>
        {!results.length && <p role="status" className="px-5 pb-5 text-sm text-slate-600">Không tìm thấy trang phù hợp.</p>}
      </dialog>
    </>
  );
}
