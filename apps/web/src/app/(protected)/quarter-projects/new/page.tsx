import type { Metadata } from 'next';
import { getQuarterPeriods, getQuarterProjectFields, requireQuarterProjectAccess } from '@/lib/quarterly-planning';
import { ProjectForm } from '../_components/project-form';

export const metadata: Metadata = { title: 'Tạo dự án quý' };

export default async function NewQuarterProjectPage() {
  await requireQuarterProjectAccess(true);
  const [{ items }, { items: fields }] = await Promise.all([getQuarterPeriods(), getQuarterProjectFields()]);
  return (
    <section>
      <ProjectForm periods={items} fields={fields} />
    </section>
  );
}
