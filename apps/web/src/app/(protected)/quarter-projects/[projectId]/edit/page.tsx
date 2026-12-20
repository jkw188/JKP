import type { Metadata } from 'next';
import { getQuarterPeriods, getQuarterProject, getQuarterProjectFields, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { ProjectForm } from '../../_components/project-form';

export const metadata: Metadata = { title: 'Sửa dự án quý' };

export default async function EditQuarterProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  await requireQuarterProjectAccess(true);
  const { projectId } = await params;
  const [project, { items }, { items: fields }] = await Promise.all([
    getQuarterProject(projectId), getQuarterPeriods(), getQuarterProjectFields(),
  ]);
  return (
    <section>
      {project.status === 'UNLINKED' && <h1 className="text-xl font-semibold">Liên kết dự án · {project.quarterLabel}</h1>}
      <ProjectForm periods={items} fields={fields} project={project} />
    </section>
  );
}
