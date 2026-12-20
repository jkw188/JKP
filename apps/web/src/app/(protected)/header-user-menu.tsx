'use client';

import { Settings, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { AccountAvatar } from '@/components/account-avatar';
import { LogoutButton } from './logout-button';

export function HeaderUserMenu({
  displayName,
  avatarVersion,
  canViewAccount,
}: {
  displayName: string;
  avatarVersion?: string;
  canViewAccount: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const shortName = displayName.trim().split(/\s+/).at(-1) ?? displayName;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !wrapRef.current?.contains(event.target)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(prev => !prev)}
        aria-label={`Menu tài khoản ${displayName}`}
        className="user-cluster flex cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1 text-left transition-colors hover:bg-white/5"
      >
        <AccountAvatar displayName={displayName} version={avatarVersion} />
        <span className="hidden max-w-36 truncate text-[12.5px] font-bold text-[#f1f5fb] sm:block" title={displayName}>
          {shortName}
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-52 rounded-lg border border-[#414b69] bg-[#303852] p-1.5 shadow-[0_20px_50px_rgba(9,13,26,0.7)]"
        >
          <div className="border-b border-[#94aed7]/15 px-2.5 py-2">
            <div className="truncate text-xs font-bold text-[#f1f5fb]">{displayName}</div>
            <div className="text-[11px] text-[#99a8c6]">JiKang Productivity</div>
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            {canViewAccount && (
              <Link
                href="/account"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-[3px] px-2.5 py-2 text-xs font-medium text-[#a2b0cc] transition-colors hover:bg-[#64c5eb]/14 hover:text-white"
              >
                <UserRound size={15} aria-hidden="true" /> Tài khoản
              </Link>
            )}
            <Link
              href="/settings"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-[3px] px-2.5 py-2 text-xs font-medium text-[#a2b0cc] transition-colors hover:bg-[#64c5eb]/14 hover:text-white"
            >
              <Settings size={15} aria-hidden="true" /> Cài đặt cá nhân
            </Link>
            <div className="my-1 h-px bg-[#94aed7]/15" />
            <LogoutButton />
          </div>
        </div>
      )}
    </div>
  );
}
