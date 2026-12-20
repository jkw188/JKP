'use client';

import { Glyph } from '@/components/ui/glyph';
import { ArrowUpRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { matchesSearch } from '@/lib/search';

export type SearchPage = { href: string; label: string; keywords?: string };

export function PageSearch({ pages }: { pages: SearchPage[] }) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);

  const results = pages.filter(page =>
    matchesSearch(`${page.label} ${page.keywords ?? ''} ${page.href}`, query),
  );
  const active = Math.min(index, Math.max(0, results.length - 1));

  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (
        event.defaultPrevented ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        !['k', 'f'].includes(event.key.toLowerCase())
      ) {
        return;
      }
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    if (!open || active < 0) return;
    document.getElementById(`page-search-result-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!results.length || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((active + offset + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[active];
      if (!target) return;
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
      router.push(target.href);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={`relative hidden transition-[width] duration-200 md:block ${
        open ? 'w-[min(47vw,560px)]' : 'w-[min(40vw,480px)]'
      }`}
    >
      <div
        className={`flex h-9 items-center gap-[11px] rounded-full border bg-[#262d46] pl-3.5 pr-2 text-[#64c5eb] transition-all ${
          open ? 'border-[#64c5eb] shadow-[0_0_0_3px_rgba(100,197,235,0.14)]' : 'border-[#414b69]'
        }`}
      >
        <Glyph name="search" className="shrink-0" />
        <input
          ref={inputRef}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={event => {
            setQuery(event.target.value);
            setIndex(0);
            setOpen(true);
          }}
          onKeyDown={handleKey}
          role="combobox"
          aria-expanded={open}
          aria-controls="page-search-results"
          aria-autocomplete="list"
          aria-activedescendant={open && results.length ? `page-search-result-${active}` : undefined}
          aria-label="Tìm trang"
          placeholder="Tìm trang hoặc chức năng…"
          className="min-w-0 flex-1 border-0 bg-transparent text-[13px] font-medium text-[#f1f5fb] outline-none placeholder:text-[#a2b0cc]"
        />
        {query ? (
          <button
            type="button"
            aria-label="Xóa từ khóa"
            onClick={() => {
              setQuery('');
              setIndex(0);
              inputRef.current?.focus();
            }}
            className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full text-[#a2b0cc] hover:bg-white/10 hover:text-white"
          >
            <X size={13} aria-hidden="true" />
          </button>
        ) : (
          <span className="flex shrink-0 gap-1 text-[10.5px] text-[#a2b0cc]" aria-hidden="true">
            <kbd className="rounded-md border border-[#435171] bg-[#323954] px-1.5 py-0.5 font-mono">Ctrl</kbd>
            <kbd className="rounded-md border border-[#435171] bg-[#323954] px-1.5 py-0.5 font-mono">K</kbd>
          </span>
        )}
      </div>

      {open && (
        <div className="absolute inset-x-0 top-[calc(100%+10px)] z-50 max-h-[calc(100dvh-76px)] overflow-auto rounded-[14px] border border-[#64c5eb]/45 bg-[#303852] p-2 shadow-[0_24px_48px_rgba(12,18,41,0.68)]">
          <div className="px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.075em] text-[#a2b0cc]">
            {query.trim() ? `Kết quả (${results.length})` : 'Tất cả trang'}
          </div>
          <ul
            id="page-search-results"
            role="listbox"
            aria-label="Kết quả tìm trang"
            className="max-h-[min(320px,54dvh)] overflow-y-auto"
          >
            {results.map((page, position) => (
              <li
                key={page.href}
                role="option"
                aria-selected={active === position}
                id={`page-search-result-${position}`}
              >
                <Link
                  href={page.href}
                  prefetch={false}
                  tabIndex={-1}
                  onMouseMove={() => {
                    if (position !== active) setIndex(position);
                  }}
                  onClick={() => {
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors ${
                    active === position
                      ? 'bg-[#64c5eb]/16 text-[#a6e3f7]'
                      : 'text-[#f1f5fb] hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{page.label}</span>
                  <ArrowUpRight
                    size={15}
                    aria-hidden="true"
                    className={active === position ? 'shrink-0 text-[#64c5eb]' : 'shrink-0 text-[#99a8c6]'}
                  />
                </Link>
              </li>
            ))}
          </ul>
          {!results.length && (
            <p role="status" className="px-3 py-4 text-xs text-[#a2b0cc]">
              Không tìm thấy trang phù hợp.
            </p>
          )}
          <div className="mt-1.5 border-t border-[#414b69] px-2.5 pt-2 text-[11px] text-[#a2b0cc]">
            ↑ ↓ Di chuyển · ↵ Mở trang · Esc Đóng
          </div>
        </div>
      )}
    </div>
  );
}
