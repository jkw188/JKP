import { projectListQuerySchema, projectStatusSchema } from '@jkp/contracts';
import Form from 'next/form';
import { Button, ButtonLink } from '@/components/ui/button';
import { getProjects, projectListHref, requireProjectAccess } from '@/lib/project-management';
import { projectStatusLabels } from './_components/project-display';
import { ProjectsTable } from './_components/projects-table';

export default async function ProjectsPage({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { canWrite, canLinkQuarterProjects } = await requireProjectAccess();
  const { q, status, cursor, create } = await searchParams;
  const filters = projectListQuerySchema.safeParse({ q, status: status === '' ? undefined : status, cursor });
  const page = filters.success ? await getProjects(filters.data) : null;
  const statusFilter = projectStatusSchema.safeParse(status);
  const search = typeof q === 'string' ? q : '';
  const hasFilters = Boolean(filters.data?.q || filters.data?.status || cursor);

  const filterForm = (
    <Form action="/projects" key={JSON.stringify([q, status])} className="filter-group">
      <div className="w-[180px]">
        <label className="sr-only" htmlFor="project-search">Tên dự án</label>
        <input className="form-input" type="search" placeholder="Tên dự án…" id="project-search" name="q" defaultValue={search} />
      </div>
      <div>
        <label className="sr-only" htmlFor="project-filter-status">Trạng thái</label>
        <select className="form-input" id="project-filter-status" name="status" defaultValue={statusFilter.data ?? ''}>
          <option value="">Tất cả trạng thái</option>
          {projectStatusSchema.options.map(value => <option key={value} value={value}>{projectStatusLabels[value]}</option>)}
        </select>
      </div>
      <Button type="submit" variant="outline">Tìm kiếm</Button>
      <ButtonLink href="/projects" variant="outline">Xóa bộ lọc</ButtonLink>
    </Form>
  );

  return (
    <section className="workspace-page">
      {!page && <div className="toolbar-bar">{filterForm}</div>}
      {!filters.success && <p role="alert" className="mt-5 text-sm text-red-700">{filters.error.issues[0].message}</p>}
      {page && (
        <>
          <ProjectsTable
            filters={filterForm}
            items={page.items}
            canWrite={canWrite}
            canLinkQuarterProjects={canLinkQuarterProjects}
            hasFilters={hasFilters}
            initialCreate={create === '1'}
          />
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
