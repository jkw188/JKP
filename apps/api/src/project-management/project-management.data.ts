import type { ProjectDto } from '@jkp/contracts';
import type { Project } from '@prisma/client';

export function toDatabaseDate(value: string | null | undefined) {
  return typeof value === 'string' ? new Date(value) : value;
}

export function serializeProject(project: Project): ProjectDto {
  const { id, accountId, name, description, sourceUrl, status, startDate, targetDate } = project;
  return {
    id,
    accountId,
    name,
    description,
    sourceUrl,
    status,
    startDate: startDate?.toISOString().slice(0, 10) ?? null,
    targetDate: targetDate?.toISOString().slice(0, 10) ?? null,
  };
}
