import type { ProjectStatus } from '@jkp/contracts';

export const projectStatusLabels: Record<ProjectStatus, string> = {
  PLANNED: 'Đã lên kế hoạch',
  IN_PROGRESS: 'Đang thực hiện',
  ON_HOLD: 'Tạm dừng',
  COMPLETED: 'Hoàn thành',
};

const statusColors: Record<ProjectStatus, string> = {
  PLANNED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-sky-50 text-sky-800',
  ON_HOLD: 'bg-amber-50 text-amber-800',
  COMPLETED: 'bg-emerald-50 text-emerald-800',
};

export function StatusLabel({ status }: { status: ProjectStatus }) {
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusColors[status]}`}>
    {projectStatusLabels[status]}
  </span>;
}

export function ProjectDate({ value }: { value: string | null }) {
  if (!value) return <span className="text-slate-600">Chưa đặt</span>;
  const [year, month, day] = value.split('-');
  return <time className="whitespace-nowrap tabular-nums" dateTime={value}>{day}/{month}/{year}</time>;
}
