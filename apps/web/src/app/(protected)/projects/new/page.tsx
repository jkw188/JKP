import { requireProjectAccess } from '@/lib/project-management';
import { ProjectForm } from '../_components/project-form';

export default async function NewProjectPage() {
  await requireProjectAccess(true);
  return (
    <section>
      <ProjectForm />
    </section>
  );
}
