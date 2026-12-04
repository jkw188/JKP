import { projectItemHref, projectItemKinds } from '@/lib/project-items';
import { getProjectDetail, getProjectItem, requireProjectAccess, requireProjectItemKind } from '@/lib/project-management';
import { ProjectItemBackLink, ProjectItemUnavailable } from '../../../../_components/project-item-display';
import { ProjectItemForm } from '../../../../_components/project-item-form';

export default async function EditProjectItemPage({ params }: PageProps<'/projects/[projectId]/[itemKind]/[itemId]/edit'>) {
  await requireProjectAccess(true);
  const { projectId, itemKind, itemId } = await params;
  const kind = requireProjectItemKind(itemKind);
  const href = projectItemHref(projectId, kind);
  const { singular } = projectItemKinds[kind];
  const [{ project, milestones }, item] = await Promise.all([getProjectDetail(projectId), getProjectItem(projectId, kind, itemId)]);
  if (!item) return <ProjectItemUnavailable href={href} />;

  return (
    <section>
      <ProjectItemBackLink href={`${href}/${item.id}`}>{project.name} / {item.title}</ProjectItemBackLink>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">Sửa {singular}</h1>
      <ProjectItemForm projectId={projectId} kind={kind} milestones={milestones} item={item} />
    </section>
  );
}
