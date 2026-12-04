import 'server-only';

import { Permission, type KnowledgeItemDto, type KnowledgeItemPage, type KnowledgeItemQuery, type TechnologyMappingList } from '@jkp/contracts';
import { notFound, redirect } from 'next/navigation';
import { ApiError } from './api';
import { authenticatedGet, requireSession } from './session';

export async function requireKnowledgeAccess(write = false) {
  const { permissions } = await requireSession();
  const canWrite = permissions.includes(Permission.KnowledgeWrite);
  if (!permissions.includes(Permission.KnowledgeRead) || (write && !canWrite)) redirect('/access-denied');
  return { canWrite };
}

async function readKnowledgeData<T>(path: string): Promise<T> {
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

function queryString(filters: KnowledgeItemQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  return params.size ? `?${params}` : '';
}

export const getTechnologyMappings = () => readKnowledgeData<TechnologyMappingList>('/knowledge/technologies');
export const getKnowledgeItem = (id: string) => readKnowledgeData<KnowledgeItemDto>(`/knowledge/items/${encodeURIComponent(id)}`);
export const getKnowledgeItems = (filters: KnowledgeItemQuery) =>
  readKnowledgeData<KnowledgeItemPage>(`/knowledge/items${queryString(filters)}`);
export const knowledgeListHref = (filters: KnowledgeItemQuery) => `/knowledge${queryString(filters)}`;
