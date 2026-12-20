import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { getQuarterProducts, getQuarterProject, getQuarterProjectFields, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { PeriodDates } from '../_components/period-dates';
import { ProductsPanel } from '../_components/products-panel';

export default async function QuarterProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { canWrite, canReadProjects } = await requireQuarterProjectAccess();
  const { projectId } = await params;
  const [project, { items: products }, { items: fields }] = await Promise.all([
    getQuarterProject(projectId),
    getQuarterProducts(projectId),
    getQuarterProjectFields(),
  ]);

  return (
    <section className="workspace-page">
      <section aria-labelledby="quarter-project-heading">
        <Link href="/quarter-projects" className="text-sm font-semibold text-teal-900 underline-offset-4 hover:underline">
          Về danh sách dự án quý
        </Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-slate-700">{project.code}</p>
            <h1 id="quarter-project-heading" className="break-words text-3xl font-bold tracking-tight">{project.name ?? project.quarterLabel}</h1>
          </div>
          {canWrite && <ButtonLink href={`/quarter-projects/${project.id}/edit`} variant="outline">
            {project.status === 'UNLINKED' ? 'Liên kết dự án' : 'Sửa dự án'}
          </ButtonLink>}
        </div>
      </section>
      <WorkspaceTabs key={project.id} label="Mục dự án quý" tabs={[
        { id: 'overview', label: 'Thông tin', content: (
        <dl className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-sm">
          <div>
            <dt className="font-semibold">Kỳ quý</dt>
            <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <span>{project.quarterLabel}</span><PeriodDates {...project} />
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Mục tiêu quý</dt>
            <dd className="mt-1 whitespace-pre-wrap break-words">{project.objective ?? '—'}</dd>
          </div>
          <div>
            <dt className="font-semibold">Lĩnh vực</dt>
            <dd className="mt-1">{project.fieldName ?? '—'}</dd>
          </div>
        </dl>
        ) },
        { id: 'products', label: 'Sản phẩm', scroll: false,
          content: (
            <ProductsPanel
              projectId={project.id}
              products={products}
              allFields={fields.map(field => field.name)}
              canWrite={canWrite && project.status === 'LINKED'}
              canLinkProjects={canWrite && project.status === 'LINKED' && canReadProjects}
            />
          ) },
      ]} />
    </section>
  );
}
