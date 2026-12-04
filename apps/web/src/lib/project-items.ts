import {
  deliverableStatusSchema, projectTaskStatusSchema, type DeliverableListQuery, type ProjectTaskListQuery,
} from '@jkp/contracts';

export const projectItemKinds = {
  tasks: { label: 'Công việc', singular: 'công việc', statuses: projectTaskStatusSchema.options },
  deliverables: { label: 'Đầu ra', singular: 'đầu ra', statuses: deliverableStatusSchema.options },
};

export type ProjectItemKind = keyof typeof projectItemKinds;
export type ProjectItemQuery = ProjectTaskListQuery | DeliverableListQuery;
export type ProjectItemStatus = NonNullable<ProjectItemQuery['status']>;

export const projectItemStatusLabels: Record<ProjectItemStatus, string> = {
  TODO: 'Cần làm',
  IN_PROGRESS: 'Đang thực hiện',
  DONE: 'Hoàn thành',
  PLANNED: 'Đã lên kế hoạch',
  DELIVERED: 'Đã bàn giao',
};

export function projectItemHref(projectId: string, kind: ProjectItemKind, { status, milestoneId, cursor }: ProjectItemQuery = {}) {
  const path = `/projects/${encodeURIComponent(projectId)}/${kind}`;
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (milestoneId) query.set('milestoneId', milestoneId);
  if (cursor) query.set('cursor', cursor);
  return query.size ? `${path}?${query}` : path;
}
