import type { MilestoneDto, ProjectDto } from '@jkp/contracts';
import type { Milestone, Prisma, Project } from '@prisma/client';

export const milestonesByDueDate: Prisma.MilestoneOrderByWithRelationInput[] = [
  { dueDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' },
];

export function toDatabaseDate(value: string | null | undefined) {
  return typeof value === 'string' ? new Date(value) : value;
}

export function serializeProject(project: Project): ProjectDto {
  const { id, accountId, name, description, status, startDate, targetDate } = project;
  return {
    id, accountId, name, description, status,
    startDate: startDate?.toISOString().slice(0, 10) ?? null,
    targetDate: targetDate?.toISOString().slice(0, 10) ?? null,
  };
}

export function serializeMilestone(milestone: Milestone): MilestoneDto {
  const { id, projectId, name, description, status, dueDate } = milestone;
  return { id, projectId, name, description, status, dueDate: dueDate?.toISOString().slice(0, 10) ?? null };
}
