'use client';

import { usePathname } from 'next/navigation';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function WorkspaceContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!window.location.hash && main.current) main.current.scrollTop = 0;
  }, [pathname]);

  return (
    <main
      ref={main}
      tabIndex={0}
      aria-label="Nội dung làm việc"
      className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain bg-[#282f49] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#64c5eb]"
    >
      <div className="flex h-full w-full min-w-0 flex-col px-3.5 py-3 sm:px-4.5 sm:pt-3.5 sm:pb-4">
        {children}
      </div>
    </main>
  );
}
