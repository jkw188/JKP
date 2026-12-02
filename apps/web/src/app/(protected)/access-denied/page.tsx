import Link from 'next/link';
import { requireSession } from '@/lib/session';

export default async function AccessDeniedPage() {
  await requireSession();
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Không có quyền truy cập</h1>
      <Link href="/dashboard" className="mt-5 inline-block text-sm font-semibold text-teal-900 underline">
        Về tổng quan
      </Link>
    </section>
  );
}
