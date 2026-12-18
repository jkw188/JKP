import { ButtonLink } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { projectItemHref, projectItemKinds } from '@/lib/project-items';
import { getProjectDetail, getProjectItem, requireProjectAccess, requireProjectItemKind } from '@/lib/project-management';
import { DeliverableEvidence } from '../../../_components/deliverable-evidence';
import { ProjectDate } from '../../../_components/project-display';
import { ProjectItemBackLink, ProjectItemStatusLabel, ProjectItemUnavailable } from '../../../_components/project-item-display';

export default async function ProjectItemDetailPage({ params }: PageProps<'/projects/[projectId]/[itemKind]/[itemId]'>) {
  const { canWrite } = await requireProjectAccess();
  const { projectId, itemKind, itemId } = await params;
  const kind = requireProjectItemKind(itemKind);
  const href = projectItemHref(projectId, kind);
  const [{ project, milestones }, item] = await Promise.all([getProjectDetail(projectId), getProjectItem(projectId, kind, itemId)]);
  if (!item) return <ProjectItemUnavailable href={href} />;
  const milestone = milestones.find(value => value.id === item.milestoneId);

  return (
    <section className="workspace-page">
      <section aria-labelledby="project-item-heading">
        <ProjectItemBackLink href={href}>{project.name} / {projectItemKinds[kind].label}</ProjectItemBackLink>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <h1 id="project-item-heading" className="min-w-0 wrap-break-word text-3xl font-bold tracking-tight">{item.title}</h1>
          {canWrite && <ButtonLink href={`${href}/${item.id}/edit`} variant="outline">Sửa {projectItemKinds[kind].singular}</ButtonLink>}
        </div>
      </section>
      <WorkspaceTabs key={item.id} label="Mục chi tiết dự án" tabs={[
        { id: 'overview', label: 'Thông tin', content: (
        <dl className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold">Trạng thái</dt>
            <dd className="mt-1"><ProjectItemStatusLabel status={item.status} /></dd>
          </div>
          <div>
            <dt className="font-semibold">Hạn</dt>
            <dd className="mt-1"><ProjectDate value={item.dueDate} /></dd>
          </div>
          <div>
            <dt className="font-semibold">Mốc</dt>
            <dd className="mt-1 wrap-break-word">{milestone?.name ?? (item.milestoneId ? 'Mốc không khả dụng' : 'Không có mốc')}</dd>
          </div>
          {item.description && (
            <div className="sm:col-span-3">
              <dt className="font-semibold">Mô tả</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-break-word">{item.description}</dd>
            </div>
          )}
        </dl>
        ) },
        ...(kind === 'deliverables' ? [{ id: 'evidence', label: 'Minh chứng',
          content: <DeliverableEvidence deliverableId={item.id} canWrite={canWrite} /> }] : []),
      ]} />
    </section>
  );
}
