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
      <div className="flex flex-wrap items-center justify-between gap-4">
        {canWrite && <ButtonLink href="/quarter-projects/new">Tạo dự án</ButtonLink>}
      </div>
      <div className="workspace-panel rounded-xl border border-slate-200 bg-white"
        role="region" aria-label="Danh sách dự án quý" tabIndex={0}>
        {projects.length === 0 ? (
          <p className="p-6 text-sm text-slate-700">Chưa có dự án quý.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">Mã</th>
                <th scope="col" className="px-4 py-3">Tên dự án</th>
                <th scope="col" className="px-4 py-3">Lĩnh vực</th>
                <th scope="col" className="px-4 py-3">Kế hoạch 3 năm</th>
                <th scope="col" className="px-4 py-3">Kỳ</th>
                <th scope="col" className="px-4 py-3">Khoảng ngày</th>
                <th scope="col" className="px-4 py-3">Trạng thái</th>
                {canWrite && <th scope="col" className="px-4 py-3">Thao tác</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {projects.map(project => (
                <tr key={project.id}>
                  <td className="px-4 py-3">{project.code}</td>
                  <td className="px-4 py-3">
                    {project.name && <Link className="font-semibold text-teal-900 underline-offset-4 hover:underline"
                      href={`/quarter-projects/${project.id}`}>{project.name}</Link>}
                  </td>
                  <td className="px-4 py-3">{project.fieldName}</td>
                  <td className="px-4 py-3">
                    {project.threeYearPlan && <PeriodDates {...project.threeYearPlan} />}
                  </td>
                  <td className="px-4 py-3">{project.quarterLabel}</td>
                  <td className="px-4 py-3"><PeriodDates {...project} /></td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={project.status === 'UNLINKED'
                      ? 'rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700'
                      : 'rounded-full bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-800'}>
                      {project.status === 'UNLINKED' ? 'Chưa liên kết' : 'Đã liên kết'}
                    </span>
                  </td>
                  {canWrite && (
                    <td className="whitespace-nowrap px-4 py-3">
                      {project.status === 'UNLINKED' ? (
                        <ButtonLink variant="outline" href={`/quarter-projects/${project.id}/edit`}>Liên kết dự án</ButtonLink>
                      ) : (
                        <Link href={`/quarter-projects/${project.id}/edit`} className="font-semibold text-teal-800 hover:underline">Sửa</Link>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
