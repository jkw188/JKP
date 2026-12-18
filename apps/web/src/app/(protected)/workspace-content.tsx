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
    <main ref={main} tabIndex={0} aria-label="Ná»™i dung lÃ m viá»‡c"
      className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700">
      <div className="mx-auto h-full min-w-0 max-w-220 px-4 py-4 has-[.blocking-page]:max-w-320 has-[.finance-overview-page]:max-w-320 has-[.finance-transactions-page]:max-w-320 has-[.knowledge-list-page]:max-w-320 has-[.learning-pathway-page]:max-w-[100rem] has-[.task-board-page]:max-w-none has-[.timetable-page]:max-w-[100rem] sm:px-6 lg:py-6">
        {children}
      </div>
    </main>
  );
}
