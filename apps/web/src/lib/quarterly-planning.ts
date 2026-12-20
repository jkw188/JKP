import 'server-only';
import { Permission, type PlanPeriodDto, type ProductDto, type QuarterProjectDto } from '@jkp/contracts';
import { notFound, redirect } from 'next/navigation';
import { ApiError } from './api';
import { authenticatedGet, requireSession } from './session';

export async function requireQuarterProjectAccess(needsWrite = false) {
  const { permissions } = await requireSession();
  const canWrite = permissions.includes(Permission.QuarterProjectWrite);
  if (!permissions.includes(Permission.QuarterProjectRead) || (needsWrite && !canWrite)) {
    redirect('/access-denied');
  }
  return {
    canWrite,
    canReadActions: permissions.includes(Permission.ActionPlanRead),
    canReadProjects: permissions.includes(Permission.ProjectRead),
  };
}

async function getQuarterlyData<T>(path: string): Promise<T> {
  try {
    return await authenticatedGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 401) redirect('/login');
      if (error.status === 403) redirect('/access-denied');
      if (error.status === 404) notFound();
    }
    throw error;
  }
}

export const getQuarterProjects = () => getQuarterlyData<{ items: QuarterProjectDto[] }>('/quarter-projects');
export const getQuarterProjectFields = () => getQuarterlyData<{ items: { id: string; name: string }[] }>('/quarter-projects/fields');
export const getQuarterProject = (id: string) =>
  getQuarterlyData<QuarterProjectDto>(`/quarter-projects/${encodeURIComponent(id)}`);
export const getQuarterProducts = (id: string) =>
  getQuarterlyData<{ items: ProductDto[] }>(`/quarter-projects/${encodeURIComponent(id)}/products`);
export const getQuarterProduct = (projectId: string, productId: string) =>
  getQuarterlyData<ProductDto>(`/quarter-projects/${encodeURIComponent(projectId)}/products/${encodeURIComponent(productId)}`);
export const getQuarterPeriods = () =>
  getQuarterlyData<{ items: PlanPeriodDto[] }>('/plan-periods?type=QUARTER');
