import { blockingWeekdays, Permission, type BlockingWeek } from '@jkp/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BlockingSlotList } from '@/components/blocking-slot-list';
import { apiMessage } from '@/lib/api';
import { blockingWeekdayLabels } from '@/lib/blocking';
import { authenticatedGet, requireSession } from '@/lib/session';

export const metadata: Metadata = { title: 'Tổng quan' };

const localWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short' });
const isoWeekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

async function TodayBlocking() {
  const weekday = blockingWeekdays[isoWeekdayNames.indexOf(localWeekday.format(new Date()))];
  try {
    const week = await authenticatedGet<BlockingWeek>('/blocking/week');
    return (
      <section className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Blocking hôm nay · {blockingWeekdayLabels[weekday]}</h2>
          <Link href="/blocking" className="text-sm font-semibold text-teal-800 underline">Thiết lập Blocking</Link>
        </div>
        <BlockingSlotList slots={week.days[weekday - 1].slots} />
      </section>
    );
  } catch (error) {
    return <p role="alert" className="mt-6 text-sm text-red-700">Không tải được Blocking. {apiMessage(error)}</p>;
  }
}

export default async function DashboardPage() {
  const user = await requireSession();
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Tổng quan</h1>
      <p className="mt-3 text-sm text-slate-700">Đang đăng nhập bằng {user.email}.</p>
      {user.permissions.includes(Permission.BlockingRead) && <TodayBlocking />}
    </section>
  );
}
