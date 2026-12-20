import { PaginatedTable } from '@/components/ui/table-pagination';
import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { getQuarterProjects, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { PeriodDates } from './_components/period-dates';

export const metadata: Metadata = { title: 'Dự án quý' };

export default async function QuarterProjectsPage() {
  const { canWrite } = await requireQuarterProjectAccess();
  const { items: projects } = await getQuarterProjects();

  return (
    <section className="workspace-page">
      <div className="toolbar-bar">
        <div className="filter-group">
          <h1 className="section-title-accent">Dự án quý</h1>
          <nav className="seg-tabs">
            <Link className="seg-btn active" href="/quarter-projects" aria-current="page">Danh sách</Link>
            {projects.filter(p => p.code && p.status !== 'UNLINKED').map(p => (
              <Link className="seg-btn" key={p.id} href={`/quarter-projects/${p.id}`}>Chi tiết {p.code}</Link>
            ))}
          </nav>
        </div>
        {canWrite && <ButtonLink href="/quarter-projects/new"><Plus aria-hidden="true" /> Tạo dự án</ButtonLink>}
      </div>
      <div className="card paginated-table-card flex flex-col">
        <PaginatedTable label="Danh sách dự án quý"
          empty={<p className="p-6 text-sm text-slate-700">Chưa có dự án quý.</p>}
          header={<thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Mã</th>
                <th scope="col" className="px-4 py-3">Tên dự án</th>
                <th scope="col" className="px-4 py-3">Kế hoạch 3 năm</th>
                <th scope="col" className="px-4 py-3">Kỳ</th>
                <th scope="col" className="px-4 py-3">Khoảng ngày</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                {canWrite && <th scope="col" className="px-4 py-3">Thao tác</th>}
              </tr>
            </thead>}
          rows={projects.map(project => (
            <tr key={project.id}>
              <td className="px-4 py-3">{project.code && <span className="badge badge-cyan badge-mono">{project.code}</span>}</td>
              <td className="px-4 py-3">
                {project.name && <Link className="font-semibold text-teal-900 underline-offset-4 hover:underline"
                  href={`/quarter-projects/${project.id}`}>{project.name}</Link>}
              </td>
              <td className="px-4 py-3">
                {project.threeYearPlan && <PeriodDates {...project.threeYearPlan} />}
              </td>
              <td className="px-4 py-3">{project.quarterLabel}</td>
              <td className="px-4 py-3"><PeriodDates {...project} /></td>
              <td className="whitespace-nowrap px-4 py-3">
                <span className={project.status === 'UNLINKED'
                  ? 'badge'
                  : 'badge badge-ok'}>
                  {project.status === 'UNLINKED' ? 'Chưa liên kết' : 'Đã liên kết'}
                </span>
              </td>
              {canWrite && (
                <td className="whitespace-nowrap px-4 py-3">
                  {project.status === 'UNLINKED' ? (
                    <ButtonLink variant="outline" href={`/quarter-projects/${project.id}/edit`}>Liên kết dự án</ButtonLink>
                  ) : (
                    <><Link href={`/quarter-projects/${project.id}`} className="row-action mr-2">Chi tiết</Link>
                    <Link href={`/quarter-projects/${project.id}/edit`} className="row-action">Sửa</Link></>
                  )}
                </td>
              )}
            </tr>
          ))} />
      </div>
    </section>
  );
}
