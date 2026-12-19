import { projectListQuerySchema, projectStatusSchema } from '@jkp/contracts';
import Form from 'next/form';
import Link from 'next/link';
import { Button, ButtonLink } from '@/components/ui/button';
import { getProjects, projectListHref, requireProjectAccess } from '@/lib/project-management';
import { ProjectDate, StatusLabel, projectStatusLabels } from './_components/project-display';

export default async function ProjectsPage({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { canWrite } = await requireProjectAccess();
  const { q, status, cursor } = await searchParams;
  const filters = projectListQuerySchema.safeParse({ q, status: status === '' ? undefined : status, cursor });
  const page = filters.success ? await getProjects(filters.data) : null;
  const statusFilter = projectStatusSchema.safeParse(status);
  const search = typeof q === 'string' ? q : '';

  return (
    <section className="workspace-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        {canWrite && <ButtonLink href="/projects/new">Tạo dự án</ButtonLink>}
      </div>
      <Form action="/projects" key={JSON.stringify([q, status])} className="flex flex-wrap items-end gap-2">
        <div className="min-w-44 flex-1">
          <label className="mb-2 block text-sm font-semibold" htmlFor="project-search">Tên dự án</label>
          <input className="form-input" type="search" id="project-search" name="q" defaultValue={search} />
        </div>
        <div>
          <label className="mb-2 block text-sm font-semibold" htmlFor="project-filter-status">Trạng thái</label>
          <select className="form-input" id="project-filter-status" name="status" defaultValue={statusFilter.data ?? ''}>
            <option value="">Tất cả trạng thái</option>
            {projectStatusSchema.options.map(value => <option key={value} value={value}>{projectStatusLabels[value]}</option>)}
          </select>
        </div>
        <Button type="submit" variant="outline">Tìm kiếm</Button>
        {(q || status || cursor) && <ButtonLink href="/projects" variant="outline">Xóa bộ lọc</ButtonLink>}
      </Form>
      {!filters.success && <p role="alert" className="mt-5 text-sm text-red-700">{filters.error.issues[0].message}</p>}
      {page && (
        <>
          <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
            role="region" aria-label="Danh sách dự án" tabIndex={0}>
            {page.items.length === 0 ? (
              <p className="p-6 text-sm text-slate-700">
                {filters.data?.q || filters.data?.status || cursor ? 'Không tìm thấy dự án phù hợp.' : 'Chưa có dự án.'}
              </p>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <tr>
                    <th scope="col" className="px-4 py-3">Tên dự án</th>
                    <th scope="col" className="px-4 py-3">Trạng thái</th>
                    <th scope="col" className="px-4 py-3">Ngày bắt đầu</th>
                    <th scope="col" className="px-4 py-3">Ngày dự kiến kết thúc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {page.items.map(project => (
                    <tr key={project.id} className="hover:bg-slate-50">
                      <td className="min-w-36 px-4 py-3 break-words">
                        <Link className="font-semibold text-teal-900 underline-offset-4 hover:underline" href={`/projects/${project.id}`}>
                          {project.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3"><StatusLabel status={project.status} /></td>
                      <td className="px-4 py-3"><ProjectDate value={project.startDate} /></td>
                      <td className="px-4 py-3"><ProjectDate value={project.targetDate} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {filters.success && (cursor || page.nextCursor) && (
            <nav className="flex flex-wrap gap-2" aria-label="Phân trang dự án">
              {cursor && <ButtonLink variant="outline" href={projectListHref({ ...filters.data, cursor: undefined })}>Về trang đầu</ButtonLink>}
              {page.nextCursor && (
                <ButtonLink variant="outline" href={projectListHref({ ...filters.data, cursor: page.nextCursor })}>Trang tiếp</ButtonLink>
              )}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
