import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { Pomodoro } from './pomodoro';

export const metadata: Metadata = { title: 'Pomodoro' };

export default async function PomodoroPage() {
  const { userId, permissions } = await requireSession();
  if (!permissions.includes(Permission.PomodoroRead)) redirect('/access-denied');
  return <Pomodoro accountId={userId} canWrite={permissions.includes(Permission.PomodoroWrite)} />;
}
