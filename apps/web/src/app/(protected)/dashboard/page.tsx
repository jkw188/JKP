import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { requireSession } from '@/lib/session';
import { DashboardBlocking } from './dashboard-blocking';

export const metadata: Metadata = { title: 'Tổng quan' };

export default async function DashboardPage() {
  const user = await requireSession();
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
      <p className="mt-3 text-sm text-slate-700">Đang đăng nhập bằng {user.email}.</p>
      {user.permissions.includes(Permission.BlockingRead) && <DashboardBlocking key={user.userId} accountId={user.userId} />}
    </section>
  );
}
