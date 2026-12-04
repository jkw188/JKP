import type { Prisma } from '@prisma/client';

export const projectItemPageSize = 25;
export const projectItemsByDueDate = [
  { dueDate: { sort: 'asc', nulls: 'last' } },
  { id: 'asc' },
] satisfies Prisma.ProjectTaskOrderByWithRelationInput[];

type ProjectItemRow<Status> = {
  id: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  description: string | null;
  dueDate: Date | null;
  status: Status;
};

export function serializeProjectItem<Status>(item: ProjectItemRow<Status>) {
  return { ...item, dueDate: item.dueDate?.toISOString().slice(0, 10) ?? null };
}

export function projectItemPage<Status>(rows: ProjectItemRow<Status>[]) {
  const items = rows.slice(0, projectItemPageSize).map(serializeProjectItem);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > projectItemPageSize && last
      ? `${last.dueDate ?? 'none'}~${last.id}` as const : null,
  };
}

export function afterProjectItemCursor(cursor: string | undefined) {
  if (!cursor) return undefined;
  const [date, id] = cursor.split('~');
  const dueDate = date === 'none' ? null : new Date(date);
  const sameDate = { dueDate, id: { gt: id } };
  return dueDate ? [sameDate, { dueDate: { gt: dueDate } }, { dueDate: null }] : [sameDate];
}
