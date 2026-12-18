import Link from 'next/link';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { getQuarterProduct, getQuarterProject, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { PeriodDates } from '../../../_components/period-dates';
import { ProductActionsPanel } from '../../../_components/product-actions-panel';
import { ProductProgressForm } from '../../../_components/product-progress-form';

export default async function QuarterProductPage({ params }: { params: Promise<{ projectId: string; productId: string }> }) {
  const { canWrite, canReadActions } = await requireQuarterProjectAccess();
  const { projectId, productId } = await params;
  const [project, product] = await Promise.all([getQuarterProject(projectId), getQuarterProduct(projectId, productId)]);
  const productPath = `/quarter-projects/${project.id}/products/${product.id}`;

  return (
    <section className="workspace-page">
      <section aria-labelledby="quarter-product-heading">
        <Link href={`/quarter-projects/${project.id}`}
          className="text-sm font-semibold text-teal-900 underline-offset-4 hover:underline">
          Về dự án {project.code}
        </Link>
        <h1 id="quarter-product-heading" className="mt-4 text-3xl font-bold tracking-tight wrap-anywhere">
          {product.name}
        </h1>
        <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3 text-sm">
          <div>
            <dt className="font-semibold">Lĩnh vực</dt>
            <dd className="mt-1 wrap-anywhere">{product.field}</dd>
          </div>
          <div>
            <dt className="font-semibold">Kỳ quý</dt>
            <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              <span>{project.quarterLabel}</span><PeriodDates {...project} />
            </dd>
          </div>
        </dl>
      </section>
      <WorkspaceTabs key={productPath} label="Mục sản phẩm" tabs={[
        { id: 'progress', label: 'Tiến độ', content: (
      <section className="rounded-xl border border-slate-200 bg-white p-5" aria-labelledby="product-progress-heading">
        <h2 id="product-progress-heading" className="text-lg font-bold">Tiến độ sản phẩm</h2>
        {canWrite ? (
          <ProductProgressForm key={productPath} productPath={productPath} progress={product.progress} />
        ) : (
          <p className="mt-3 whitespace-pre-wrap text-sm wrap-anywhere">{product.progress ?? 'Chưa ghi tiến độ.'}</p>
        )}
      </section>
        ) },
        ...(canReadActions ? [{ id: 'actions', label: 'Action liên kết', content: (
          <ProductActionsPanel key={`${productPath}/${project.quarterPeriodId}`}
            actionsPath={`${productPath}/actions`} canWrite={canWrite} />
        ) }] : []),
      ]} />
    </section>
  );
}
