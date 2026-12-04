import { projectItemHref, projectItemKinds } from '@/lib/project-items';
import { getProjectDetail, requireProjectAccess, requireProjectItemKind } from '@/lib/project-management';
import { ProjectItemBackLink } from '../../../_components/project-item-display';
import { ProjectItemForm } from '../../../_components/project-item-form';

export default async function NewProjectItemPage({ params }: PageProps<'/projects/[projectId]/[itemKind]/new'>) {
  await requireProjectAccess(true);
  const { projectId, itemKind } = await params;
  const kind = requireProjectItemKind(itemKind);
  const { project, milestones } = await getProjectDetail(projectId);
  const href = projectItemHref(projectId, kind);
  const { label, singular } = projectItemKinds[kind];

  return (
    <section>
      <ProjectItemBackLink href={href}>{project.name} / {label}</ProjectItemBackLink>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">Thêm {singular}</h1>
      <ProjectItemForm projectId={projectId} kind={kind} milestones={milestones} />
    </section>
  );
}
