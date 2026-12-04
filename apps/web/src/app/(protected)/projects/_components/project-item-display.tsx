import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { projectItemStatusLabels, type ProjectItemStatus } from '@/lib/project-items';

const statusColors: Record<ProjectItemStatus, string> = {
  TODO: 'bg-slate-100 text-slate-700',
  PLANNED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-sky-50 text-sky-800',
  DONE: 'bg-emerald-50 text-emerald-800',
  DELIVERED: 'bg-emerald-50 text-emerald-800',
};

export function ProjectItemStatusLabel({ status }: { status: ProjectItemStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[status]}`}>
    {projectItemStatusLabels[status]}
  </span>;
}

export function ProjectItemBackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="text-sm font-semibold text-teal-900 underline-offset-4 hover:underline">{children}</Link>;
}

export function ProjectItemUnavailable({ href }: { href: string }) {
  return (
    <section>
      <h1 className="text-2xl font-bold">Bản ghi không khả dụng trong dự án này</h1>
      <ButtonLink className="mt-5" href={href} variant="outline">Về danh sách</ButtonLink>
    </section>
  );
}
