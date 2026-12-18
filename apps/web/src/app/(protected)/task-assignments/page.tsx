import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireSession } from '@/lib/session';
import { TaskAssignmentBoard } from './task-assignment-board';

export const metadata: Metadata = { title: 'Task Assignment' };

export default async function TaskAssignmentsPage({ searchParams }: {
  searchParams: Promise<{ taskId?: string | string[] }>;
}) {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.TaskAssignmentRead)) redirect('/access-denied');

  const taskId = z.uuid().safeParse((await searchParams).taskId).data;
  return <TaskAssignmentBoard key={taskId} taskId={taskId} canWrite={permissions.includes(Permission.TaskAssignmentWrite)} />;
}
