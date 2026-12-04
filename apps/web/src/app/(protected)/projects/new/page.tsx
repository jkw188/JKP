import { requireProjectAccess } from '@/lib/project-management';
import { ProjectForm } from '../_components/project-form';

export default async function NewProjectPage() {
  await requireProjectAccess(true);
  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Tạo dự án</h1>
      <ProjectForm />
    </section>
  );
}
