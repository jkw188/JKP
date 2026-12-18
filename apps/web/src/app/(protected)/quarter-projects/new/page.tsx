import type { Metadata } from 'next';
import { getQuarterPeriods, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { ProjectForm } from '../_components/project-form';

export const metadata: Metadata = { title: 'Tạo dự án quý' };

export default async function NewQuarterProjectPage() {
  await requireQuarterProjectAccess(true);
  const { items } = await getQuarterPeriods();
  return (
    <section>
      <ProjectForm periods={items} />
    </section>
  );
}
