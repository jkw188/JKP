import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { getProjectDetail, requireProjectAccess } from '@/lib/project-management';
import { MilestonesPanel } from '../_components/milestones-panel';
import { ProjectDate, StatusLabel } from '../_components/project-display';

export default async function ProjectDetailPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { canWrite } = await requireProjectAccess();
  const { projectId } = await params;
  const { project, milestones } = await getProjectDetail(projectId);

  return (
    <section className="workspace-page">
      <section aria-labelledby="project-heading">
        <Link href="/projects" className="text-sm font-semibold text-teal-900 underline-offset-4 hover:underline">
          Về danh sách dự án
        </Link>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <h1 id="project-heading" className="min-w-0 text-3xl font-bold tracking-tight wrap-break-word">{project.name}</h1>
          {canWrite && <ButtonLink href={`/projects/${project.id}/edit`} variant="outline">Sửa dự án</ButtonLink>}
        </div>
      </section>
      <nav className="flex flex-wrap gap-2" aria-label="Công việc và đầu ra của dự án">
        <ButtonLink href={`/projects/${project.id}/tasks`} variant="outline">Công việc</ButtonLink>
        <ButtonLink href={`/projects/${project.id}/deliverables`} variant="outline">Đầu ra</ButtonLink>
      </nav>
      <WorkspaceTabs key={project.id} label="Mục dự án" tabs={[
        { id: 'overview', label: 'Thông tin', content: (
        <dl className="grid gap-5 rounded-xl border border-slate-200 bg-white p-5 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold">Trạng thái</dt>
            <dd className="mt-1"><StatusLabel status={project.status} /></dd>
          </div>
          <div>
            <dt className="font-semibold">Ngày bắt đầu</dt>
            <dd className="mt-1"><ProjectDate value={project.startDate} /></dd>
          </div>
          <div>
            <dt className="font-semibold">Ngày dự kiến kết thúc</dt>
            <dd className="mt-1"><ProjectDate value={project.targetDate} /></dd>
          </div>
          {project.description && (
            <div className="sm:col-span-3">
              <dt className="font-semibold">Mô tả</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-break-word">{project.description}</dd>
            </div>
          )}
        </dl>
        ) },
        { id: 'milestones', label: 'Các mốc', scroll: false,
          content: <MilestonesPanel projectId={project.id} milestones={milestones} canWrite={canWrite} /> },
      ]} />
    </section>
  );
}
