import type { LearningProgressDto, LessonStatus } from '@jkp/contracts';
import Link from 'next/link';

export const lessonStatusLabels: Record<LessonStatus, string> = {
  NOT_STARTED: 'Chưa học',
  IN_PROGRESS: 'Đang học',
  COMPLETED: 'Hoàn tất',
};

const lessonStatusStyles: Record<LessonStatus, string> = {
  NOT_STARTED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-amber-50 text-amber-800',
  COMPLETED: 'bg-teal-50 text-teal-900',
};

export function LessonStatusLabel({ status }: { status: LessonStatus }) {
  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${lessonStatusStyles[status]}`}>
      {lessonStatusLabels[status]}
    </span>
  );
}

export function LearningProgress({ value, label }: { value: LearningProgressDto; label: string }) {
  const { completedLessons, totalLessons, progressPercent } = value;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="font-semibold tabular-nums text-teal-900">{progressPercent}%</span>
      </div>
      <progress
        className="block h-2 w-full appearance-none overflow-hidden rounded-full [&::-moz-progress-bar]:bg-teal-700 [&::-webkit-progress-bar]:bg-slate-100 [&::-webkit-progress-value]:bg-teal-700"
        aria-label={label}
        value={progressPercent}
        max={100}
      />
      <p className="text-sm text-slate-700">
        {completedLessons}/{totalLessons} bài hoàn tất
        {totalLessons === 0 && ' · Chưa có bài'}
        {totalLessons > 0 && completedLessons === totalLessons && ' · Hoàn tất'}
      </p>
    </div>
  );
}

export function LearningDescription({ text }: { text: string | null }) {
  return text ? <p className="whitespace-pre-wrap wrap-break-word text-sm text-slate-700">{text}</p> : null;
}

export function LearningBreadcrumbs({ links }: { links: { href: string; title: string }[] }) {
  return (
    <nav aria-label="Đường dẫn học tập" className="mb-4">
      <ol className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-slate-700">
        <li><Link href="/learning/roadmaps" className="text-teal-800 underline">Lộ trình học tập</Link></li>
        {links.map(({ href, title }) => (
          <li key={href} className="min-w-0 wrap-break-word">
            <span className="mr-2 text-slate-500" aria-hidden="true">/</span>
            <Link href={href} className="text-teal-800 underline">{title}</Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
