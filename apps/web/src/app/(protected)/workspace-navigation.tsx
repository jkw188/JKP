'use client';

import { Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { BrandMark } from '@/components/brand';

export type WorkspaceGroup = { id: string; label: string; icon: ReactNode; hrefs: string[]; links: ReactNode };

export function WorkspaceNavigation({ groups }: { groups: WorkspaceGroup[] }) {
  const pathname = usePathname();
  const activeGroup = groups.find(group =>
    group.hrefs.some(href => pathname === href || pathname.startsWith(`${href}/`)),
  )?.id;

  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setOpenGroup(null);
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onToggleMobile() {
      setMobileOpen(prev => !prev);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenGroup(null);
        setMobileOpen(false);
      }
    }
    window.addEventListener('jkp:toggle-rail', onToggleMobile);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('jkp:toggle-rail', onToggleMobile);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Đóng điều hướng"
          tabIndex={-1}
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 top-[var(--header-h)] z-40 bg-[#090d1a]/60 md:hidden"
        />
      )}
      <aside
        aria-label="Điều hướng chính"
        className={`icon-rail fixed inset-y-0 left-0 top-[var(--header-h)] w-[var(--rail-w)] md:static md:row-span-2 md:h-full ${
          mobileOpen ? 'flex shadow-[8px_20px_40px_rgba(1,4,17,0.65)]' : 'hidden md:flex'
        }`}
        onClick={event => {
          if (event.target instanceof Element && event.target.closest('a[href]')) {
            setOpenGroup(null);
            setMobileOpen(false);
          }
        }}
      >
        <Link href="/dashboard" className="rail-brand" title="JiKang Productivity" aria-label="Về Tổng quan"
          aria-current={pathname === '/dashboard' ? 'page' : undefined}>
          <BrandMark size={32} />
        </Link>
        <nav className="flex w-full flex-1 flex-col items-center py-2.5">
          {groups.map(group => {
            const isOpen = openGroup === group.id;
            const isActive = activeGroup === group.id;
            return (
              <Fragment key={group.id}>
                {(group.id === 'learning' || group.id === 'admin') && <div className="rail-divider" aria-hidden="true" />}
                <div className={`rail-item ${isOpen ? 'open' : ''}`}>
                  <button
                    type="button"
                    className={`rail-btn ${isActive ? 'active' : ''}`}
                    title={group.label}
                    aria-label={group.label}
                    aria-expanded={isOpen}
                    onClick={() => setOpenGroup(prev => (prev === group.id ? null : group.id))}
                  >
                    {group.icon}
                  </button>
                  <div className="rail-flyout">
                    <div className="flyout-title">{group.label}</div>
                    <div className="flex flex-col gap-0.5">{group.links}</div>
                  </div>
                </div>
              </Fragment>
            );
          })}
        </nav>
      </aside>
    </>
  );
}

export function MobileRailToggle() {
  const [open, setOpen] = useState(false);

  return (
    <button
      type="button"
      className="icon-circle-btn menu-toggle"
      aria-label={open ? 'Đóng điều hướng' : 'Mở điều hướng'}
      onClick={() => {
        setOpen(prev => !prev);
        window.dispatchEvent(new CustomEvent('jkp:toggle-rail'));
      }}
    >
      {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
    </button>
  );
}
