import 'server-only';
import {
  Permission, type DeliverableDto, type DeliverablePage, type ProjectDetailDto,
  type ProjectListQuery, type ProjectPage, type ProjectTaskDto, type ProjectTaskPage,
} from '@jkp/contracts';
import { notFound, redirect } from 'next/navigation';
import { ApiError } from './api';
import { authenticatedGet, requireSession } from './session';
import { projectItemHref, type ProjectItemKind, type ProjectItemQuery } from './project-items';

export async function requireProjectAccess(needsWrite = false) {
  const { permissions } = await requireSession();
  const canWrite = permissions.includes(Permission.ProjectWrite);
  if (!permissions.includes(Permission.ProjectRead) || (needsWrite && !canWrite)) redirect('/access-denied');
  return { canWrite };
}

export function requireProjectItemKind(kind: string): ProjectItemKind {
  if (kind === 'tasks' || kind === 'deliverables') return kind;
  notFound();
}

async function getProjectData<T>(path: string, onMissing: () => T = notFound): Promise<T> {
  try {
    return await authenticatedGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/login');
      if (error.status === 403) redirect('/access-denied');
      if (error.status === 404) return onMissing();
    }
    throw error;
  }
}

export function projectListHref({ q, status, cursor }: ProjectListQuery) {
  const query = new URLSearchParams();
  if (q) query.set('q', q);
  if (status) query.set('status', status);
  if (cursor) query.set('cursor', cursor);
  const search = query.toString();
  return search ? `/projects?${search}` : '/projects';
}

export const getProjects = (query: ProjectListQuery) => getProjectData<ProjectPage>(projectListHref(query));
export const getProjectDetail = (id: string) => getProjectData<ProjectDetailDto>(`/projects/${encodeURIComponent(id)}`);

export function getProjectItems(projectId: string, kind: ProjectItemKind, query: ProjectItemQuery) {
  return getProjectData<ProjectTaskPage | DeliverablePage | null>(projectItemHref(projectId, kind, query), () => null);
}

export function getProjectItem(projectId: string, kind: ProjectItemKind, itemId: string) {
  const path = `${projectItemHref(projectId, kind)}/${encodeURIComponent(itemId)}`;
  return getProjectData<ProjectTaskDto | DeliverableDto | null>(path, () => null);
}
