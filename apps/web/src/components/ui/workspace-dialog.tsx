'use client';

import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

const dialogWidths = {
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-4xl',
} as const;

export function WorkspaceDialog({ title, onClose, size = 'lg', children }: {
  title: string; onClose: () => void; size?: keyof typeof dialogWidths; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const current = dialog.current;
    if (current && !current.open) current.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={titleId}
      className={`jkp-workspace fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] ${dialogWidths[size]} overflow-y-auto overscroll-contain rounded-lg border border-[#414b69] bg-[#303852] p-0 text-[#f1f5fb] shadow-[0_24px_60px_rgba(9,13,26,0.75)] backdrop:bg-[#090d1a]/70 backdrop:backdrop-blur-[2px]`}
    >
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-[#94aed7]/15 bg-[#282f49]/95 px-5 py-3 backdrop-blur">
        <h2 id={titleId} className="section-title-accent text-sm font-bold text-[#f1f5fb]">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Đóng"
          onClick={() => dialog.current?.close()}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded border border-[#414b69] bg-[#262d46] text-[#a2b0cc] transition-colors hover:border-[#64c5eb] hover:text-[#64c5eb] focus-visible:outline-2 focus-visible:outline-[#64c5eb]"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className="p-4 sm:p-5">{children}</div>
    </dialog>
  );
}
