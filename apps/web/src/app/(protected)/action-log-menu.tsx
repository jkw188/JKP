'use client';

import type { EffectiveFeature } from '@jkp/contracts';
import { NotebookPen } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { MenuLink } from './menu-link';

export function ActionLogMenu({ initialAccess }: { initialAccess: EffectiveFeature }) {
  const pathname = usePathname();
  const router = useRouter();
  const restoredPath = useRef<string | null>(null);
  const [checkedAccess, setCheckedAccess] = useState<{ initial: EffectiveFeature; canRead: boolean }>();
  const { canRead, canWrite, state } = initialAccess;

  useEffect(() => {
    let controller: AbortController | undefined;
    async function check() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const { items } = await api<{ items: EffectiveFeature[] }>('/features', { signal: request.signal });
        const access = items.find(feature => feature.featureCode === 'ACTION_LOG');
        if (request.signal.aborted || !access) return;
        setCheckedAccess({ initial: initialAccess, canRead: access.canRead });
        const restored = restoredPath.current === window.location.pathname;
        if (restored) restoredPath.current = null;
        if (restored || access.state !== state || access.canRead !== canRead || access.canWrite !== canWrite) router.refresh();
      } catch {
        // The menu already has the state from the server render. The target pages verify access again.
      }
    }

    const focus = () => void check();
    const restoreRoute = () => {
      const path = window.location.pathname;
      restoredPath.current = path.startsWith('/action-logs') ? path : null;
      void check();
    };
    const restorePage = (event: PageTransitionEvent) => { if (event.persisted) restoreRoute(); };
    void check();
    window.addEventListener('focus', focus);
    window.addEventListener('pageshow', restorePage);
    window.addEventListener('popstate', restoreRoute);
    return () => {
      controller?.abort();
      window.removeEventListener('focus', focus);
      window.removeEventListener('pageshow', restorePage);
      window.removeEventListener('popstate', restoreRoute);
    };
  }, [initialAccess, pathname, router, canRead, canWrite, state]);

  const visible = checkedAccess?.initial === initialAccess ? checkedAccess.canRead : canRead;
  return visible && (
    <MenuLink href="/action-logs" prefetch={false}><NotebookPen size={17} aria-hidden="true" /> Action Log</MenuLink>
  );
}
