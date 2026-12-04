import { normalizeTechnologyKey, type KnowledgeItemDto, type TechnologyMappingDto } from '@jkp/contracts';

export const statusLabels: Record<KnowledgeItemDto['status'], string> = {
  BACKLOG: 'Backlog',
  PLANNED: 'Planned',
  IN_PROGRESS: 'In Progress',
  FINISHED: 'Finished',
  ON_HOLD: 'On Hold',
};

export const priorityLabels: Record<NonNullable<KnowledgeItemDto['priority']>, string> = {
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export function technologyFields(mappings: TechnologyMappingDto[]) {
  const fields = new Map<string, string>();
  for (const { field } of mappings) {
    const key = normalizeTechnologyKey(field);
    if (!fields.has(key)) fields.set(key, field);
  }
  return [...fields.values()];
}
