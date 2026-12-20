'use client';

import { formatCalendarDateVn, type ActionLogProjects } from '@jkp/contracts';

export function QuarterProjectSelect({ projects, value, onChange, disabled }: {
  projects: ActionLogProjects;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block min-w-0 space-y-1 text-sm font-semibold">
      <span className="sr-only">Dự án quý</span>
      <select className="form-input" value={value} required disabled={disabled} onChange={event => onChange(event.target.value)}>
        <option value="" disabled>Chọn dự án quý</option>
        {projects.items.map(project => (
          <option key={project.id} value={project.id}>
            {project.name ? `${project.name} · ` : ''}{project.quarterLabel}
            {' · '}{formatCalendarDateVn(project.startDate)} – {formatCalendarDateVn(project.endDate)}
            {projects.currentProjectId === project.id ? ' (Hiện tại)' : ''}
          </option>
        ))}
      </select>
    </label>
  );
}
