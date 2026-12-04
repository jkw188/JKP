import { getProjectDetail, requireProjectAccess } from '@/lib/project-management';
import { ProjectForm } from '../../_components/project-form';

export default async function EditProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  await requireProjectAccess(true);
  const { projectId } = await params;
  const { project } = await getProjectDetail(projectId);
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Sửa dự án</h1>
      <ProjectForm key={project.id} project={project} />
    </section>
  );
}
