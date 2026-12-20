import { getProjectDetail, requireProjectAccess } from '@/lib/project-management';
import { ProjectDetailPanel } from '../_components/project-detail-panel';

export default async function ProjectDetailPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { canWrite, canLinkQuarterProjects } = await requireProjectAccess();
  const { projectId } = await params;
  const { project, linkedQuarterProducts } = await getProjectDetail(projectId);

  return (
    <ProjectDetailPanel
      initialProject={project}
      linkedQuarterProducts={linkedQuarterProducts}
      canWrite={canWrite}
      canLinkQuarterProjects={canLinkQuarterProjects}
    />
  );
}
