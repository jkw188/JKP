import { redirect } from 'next/navigation';
import { requireProjectAccess } from '@/lib/project-management';

export default async function NewProjectPage() {
  await requireProjectAccess(true);
  redirect('/projects?create=1');
}
