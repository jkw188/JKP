import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { TaskAssignmentBoard } from './task-assignment-board';

export const metadata: Metadata = { title: 'Task Assignment' };

export default async function TaskAssignmentsPage() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.TaskAssignmentRead)) redirect('/access-denied');

  return <TaskAssignmentBoard canWrite={permissions.includes(Permission.TaskAssignmentWrite)} />;
}
