'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function MenuLink({ href, children, prefetch }: { href: string; children: ReactNode; prefetch?: boolean }) {
  const pathname = usePathname();
  const selected = pathname === href || pathname.startsWith(`${href}/`);
  const color = selected ? 'bg-teal-50 text-teal-900' : 'text-slate-700 hover:bg-slate-50';
  return (
    <Link href={href} prefetch={prefetch} aria-current={pathname === href ? 'page' : selected ? 'location' : undefined}
      className={`flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-teal-700 ${color}`}>
      {children}
    </Link>
  );
}
