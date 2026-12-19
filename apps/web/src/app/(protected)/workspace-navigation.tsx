'use client';

import { ChevronDown, Menu, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Brand } from '@/components/brand';

export type WorkspaceGroup = { id: string; label: string; icon: ReactNode; hrefs: string[]; links: ReactNode };

export function WorkspaceNavigation({ home, groups }: { home: ReactNode; groups: WorkspaceGroup[] }) {
  const pathname = usePathname();
  const activeGroup = groups.find(group => group.hrefs.some(href => pathname === href || pathname.startsWith(`${href}/`)))?.id;
  const [selection, setSelection] = useState<{ path: string; id?: string }>();
  const [mobilePath, setMobilePath] = useState<string>();
  const toolbar = useRef<HTMLButtonElement>(null);
  const id = useId();
  const expanded = selection?.path === pathname ? selection.id : activeGroup;
  const mobileOpen = mobilePath === pathname;

  useEffect(() => {
    if (!mobileOpen) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || window.matchMedia('(min-width: 768px)').matches) return;
      setMobilePath(undefined);
      toolbar.current?.focus();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [mobileOpen]);

  return (
    <aside className="relative z-20 flex min-h-0 min-w-0 flex-col border-b border-slate-200 bg-white md:border-r md:border-b-0">
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-2 md:px-4 md:py-4">
        <Brand />
        <button ref={toolbar} type="button" aria-label={mobileOpen ? 'Đóng điều hướng' : 'Mở điều hướng'}
          className="grid size-10 place-items-center rounded-lg text-slate-700 hover:bg-teal-50 focus-visible:outline-teal-700 md:hidden"
          aria-controls={id} aria-expanded={mobileOpen} onClick={() => setMobilePath(mobileOpen ? undefined : pathname)}>
          {mobileOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      {mobileOpen && <button type="button" aria-label="Đóng menu" tabIndex={-1} onClick={() => setMobilePath(undefined)}
        className="fixed inset-0 top-14 bg-slate-900/25 md:hidden" />}
      <nav id={id} aria-label="Điều hướng chính"
        className={`absolute inset-x-0 top-full max-h-[calc(100dvh-4rem)] min-h-0 space-y-1 overflow-y-auto overscroll-contain border-b border-slate-200 bg-white p-3 shadow-lg md:static md:block md:max-h-none md:border-0 md:shadow-none ${mobileOpen ? 'block' : 'hidden'}`}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest('a[href]')) setMobilePath(undefined);
        }}>
        {home}
        {groups.map(group => {
          const open = expanded === group.id;
          return (
            <div key={group.id}>
              <button type="button" aria-controls={`${id}-${group.id}`} aria-expanded={open}
                className={`flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${activeGroup === group.id ? 'bg-teal-50 text-teal-900' : 'text-slate-700 hover:bg-slate-100'}`}
                onClick={() => setSelection({ path: pathname, id: open ? undefined : group.id })}>
                {group.icon}
                <span className="flex-1">{group.label}</span>
                <ChevronDown size={15} aria-hidden="true" className={open ? 'rotate-180' : ''} />
              </button>
              <div id={`${id}-${group.id}`} hidden={!open} className="ml-4 border-l border-slate-200 py-1 pl-1.5">
                {group.links}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
