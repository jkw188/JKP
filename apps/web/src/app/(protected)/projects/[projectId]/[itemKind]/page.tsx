import { deliverableListQuerySchema, projectTaskListQuerySchema } from '@jkp/contracts';
import Form from 'next/form';
import Link from 'next/link';
import { Button, ButtonLink } from '@/components/ui/button';
import { projectItemHref, projectItemKinds, projectItemStatusLabels } from '@/lib/project-items';
import { getProjectDetail, getProjectItems, requireProjectAccess, requireProjectItemKind } from '@/lib/project-management';
import { ProjectDate } from '../../_components/project-display';
import { ProjectItemBackLink, ProjectItemStatusLabel } from '../../_components/project-item-display';

export default async function ProjectItemsPage({ params, searchParams }: PageProps<'/projects/[projectId]/[itemKind]'>) {
  const { canWrite } = await requireProjectAccess();
  const { projectId, itemKind } = await params;
  const kind = requireProjectItemKind(itemKind);
  const paths = projectItemKinds[kind];
  const href = projectItemHref(projectId, kind);
  const { status, milestoneId, cursor } = await searchParams;
  const schema = kind === 'tasks' ? projectTaskListQuerySchema : deliverableListQuerySchema;
  const filters = schema.safeParse({ status: status === '' ? undefined : status, milestoneId: milestoneId === '' ? undefined : milestoneId, cursor });
  const [{ project, milestones }, page] = await Promise.all([
    getProjectDetail(projectId),
    filters.success ? getProjectItems(projectId, kind, filters.data) : null,
  ]);
  const milestoneNames = new Map(milestones.map(milestone => [milestone.id, milestone.name]));
  const hasFilters = Boolean(status || milestoneId || cursor);

  return (
    <section>
      <ProjectItemBackLink href={`/projects/${project.id}`}>{project.name}</ProjectItemBackLink>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">{paths.label}</h1>
        {canWrite && <ButtonLink href={`${href}/new`}>Thêm {paths.singular}</ButtonLink>}
      </div>
      <Form action={href} key={JSON.stringify([status, milestoneId])} className="mt-6 flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="item-status">Trạng thái</label>
          <select className="form-input" id="item-status" name="status" defaultValue={filters.data?.status ?? ''}>
            <option value="">Tất cả trạng thái</option>
            {paths.statuses.map(value => <option key={value} value={value}>{projectItemStatusLabels[value]}</option>)}
          </select>
        </div>
        <div className="min-w-36 max-w-full">
          <label className="mb-2 block text-sm font-semibold" htmlFor="item-milestone">Mốc</label>
          <select className="form-input" id="item-milestone" name="milestoneId" defaultValue={filters.data?.milestoneId ?? ''}>
            <option value="">Tất cả mốc</option>
            {milestones.map(milestone => <option key={milestone.id} value={milestone.id}>{milestone.name}</option>)}
          </select>
        </div>
        <Button type="submit" variant="outline">Lọc</Button>
        {hasFilters && <ButtonLink href={href} variant="outline">Xóa bộ lọc</ButtonLink>}
      </Form>
      {!filters.success && <p role="alert" className="mt-5 text-sm text-red-700">{filters.error.issues[0].message}</p>}
      {filters.success && !page && <p role="alert" className="mt-5 text-sm text-red-700">Bộ lọc hiện tại không còn khả dụng. Hãy chọn lại mốc hoặc xóa bộ lọc.</p>}
      {page && (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {page.items.length === 0 ? (
            <p className="p-6 text-sm text-slate-700">
              {hasFilters ? `Không tìm thấy ${paths.singular} phù hợp.` : `Chưa có ${paths.singular} nào.`}
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-3">Tên {paths.singular}</th>
                  <th scope="col" className="px-4 py-3">Trạng thái</th>
                  <th scope="col" className="px-4 py-3">Hạn</th>
                  <th scope="col" className="px-4 py-3">Mốc</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {page.items.map(item => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="min-w-36 px-4 py-3 wrap-break-word">
                      <Link href={`${href}/${item.id}`} className="font-semibold text-teal-900 underline-offset-4 hover:underline">
                        {item.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><ProjectItemStatusLabel status={item.status} /></td>
                    <td className="px-4 py-3"><ProjectDate value={item.dueDate} /></td>
                    <td className="min-w-28 px-4 py-3 wrap-break-word">{item.milestoneId ? milestoneNames.get(item.milestoneId) ?? 'Mốc không khả dụng' : 'Không có mốc'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {page && filters.success && (cursor || page.nextCursor) && (
        <nav className="mt-4 flex flex-wrap gap-3" aria-label="Phân trang">
          {cursor && (
            <ButtonLink variant="outline" href={projectItemHref(projectId, kind, { ...filters.data, cursor: undefined })}>Về trang đầu</ButtonLink>
          )}
          {page.nextCursor && (
            <ButtonLink variant="outline" href={projectItemHref(projectId, kind, { ...filters.data, cursor: page.nextCursor })}>Trang tiếp</ButtonLink>
          )}
        </nav>
      )}
    </section>
  );
}
