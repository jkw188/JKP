import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { Timetable } from './timetable';

export const metadata: Metadata = { title: 'Thời khóa biểu' };

export default async function TimetablePage() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.TimetableRead)) redirect('/access-denied');
  const canReadBlocking = permissions.includes(Permission.BlockingRead);
  return <Timetable canWrite={permissions.includes(Permission.TimetableWrite)}
    canReadBlocking={canReadBlocking} canWriteBlocking={canReadBlocking && permissions.includes(Permission.BlockingWrite)} />;
}
