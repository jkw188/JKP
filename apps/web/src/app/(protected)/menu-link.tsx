'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function MenuLink({ href, children, prefetch }: { href: string; children: ReactNode; prefetch?: boolean }) {
  const pathname = usePathname();
  const selected = pathname === href || pathname.startsWith(`${href}/`);
  const color = selected
    ? 'bg-[#64c5eb]/16 text-[#a6e3f7]'
    : 'text-[#a2b0cc] hover:bg-[#64c5eb]/14 hover:text-white';
  return (
    <Link
      href={href}
      prefetch={prefetch}
      aria-current={pathname === href ? 'page' : selected ? 'location' : undefined}
      className={`flex min-h-8 items-center gap-2 rounded-[3px] px-2.5 py-1.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#64c5eb] ${color}`}
    >
      {children}
    </Link>
  );
}
