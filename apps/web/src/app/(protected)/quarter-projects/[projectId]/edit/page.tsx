import type { Metadata } from 'next';
import { getQuarterPeriods, getQuarterProject, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { ProjectForm } from '../../_components/project-form';

export const metadata: Metadata = { title: 'Sửa dự án quý' };

export default async function EditQuarterProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  await requireQuarterProjectAccess(true);
  const { projectId } = await params;
  const [project, { items }] = await Promise.all([getQuarterProject(projectId), getQuarterPeriods()]);
  return (
    <section>
      <ProjectForm periods={items} project={project} />
    </section>
  );
}
