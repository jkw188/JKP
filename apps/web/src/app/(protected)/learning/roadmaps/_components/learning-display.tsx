import type { LearningProgressDto, LessonStatus } from '@jkp/contracts';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

export const lessonStatusLabels: Record<LessonStatus, string> = {
  NOT_STARTED: 'Chưa học',
  IN_PROGRESS: 'Đang học',
  COMPLETED: 'Hoàn tất',
};

const lessonStatusBadgeClasses: Record<LessonStatus, string> = {
  NOT_STARTED: 'badge',
  IN_PROGRESS: 'badge badge-warn',
  COMPLETED: 'badge badge-ok',
};

export function LessonStatusLabel({ status }: { status: LessonStatus }) {
  return (
    <span className={lessonStatusBadgeClasses[status]}>
      {lessonStatusLabels[status]}
    </span>
  );
}

export function getProgressBadge(value: LearningProgressDto): { label: string; className: string } {
  if (value.totalLessons === 0) {
    return { label: 'Chưa có bài', className: 'badge' };
  }
  if (value.completedLessons === value.totalLessons) {
    return { label: 'Hoàn tất', className: 'badge badge-ok' };
  }
  if (value.completedLessons > 0) {
    return { label: 'Đang học', className: 'badge badge-warn' };
  }
  return { label: 'Chưa bắt đầu', className: 'badge' };
}

export function LearningProgress({
  value,
  label,
  compact = false,
}: {
  value: LearningProgressDto;
  label: string;
  compact?: boolean;
}) {
  const { completedLessons, totalLessons, progressPercent } = value;
  const isDone = totalLessons > 0 && completedLessons === totalLessons;

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-xs font-medium text-[#a2b0cc]">{label}</span>
        <span
          className={`font-mono text-xs font-bold tabular-nums ${
            isDone ? 'text-[#2ecc8f]' : 'text-[#a6e3f7]'
          }`}
        >
          {progressPercent}%
        </span>
      </div>
      <div
        className="prog-track"
        role="progressbar"
        aria-label={label}
        aria-valuenow={progressPercent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="prog-fill"
          style={{
            width: `${progressPercent}%`,
            ...(isDone
              ? {
                  background: 'linear-gradient(90deg, #25b37c, #5be3ac)',
                  boxShadow: '0 0 8px rgba(46, 204, 143, 0.35)',
                }
              : undefined),
          }}
        />
      </div>
      <p className="text-[11.5px] text-[#99a8c6] tabular-nums">
        {completedLessons}/{totalLessons} bài hoàn tất
        {totalLessons === 0 && ' · Chưa có bài'}
        {isDone && ' · Hoàn tất'}
      </p>
    </div>
  );
}

export function LearningDescription({
  text,
  className,
}: {
  text: string | null;
  className?: string;
}) {
  if (!text) return null;
  return (
    <p
      className={`whitespace-pre-wrap wrap-break-word text-[12.5px] leading-relaxed text-[#a2b0cc] ${className ?? ''}`}
    >
      {text}
    </p>
  );
}

export function LearningBreadcrumbs({ links }: { links: { href: string; title: string }[] }) {
  return (
    <nav aria-label="Đường dẫn học tập">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-[#99a8c6]">
        <li>
          <Link
            href="/learning/roadmaps"
            className="rounded px-1.5 py-0.5 text-[#a6e3f7] transition-colors hover:bg-[#64c5eb]/12 hover:text-white"
          >
            Lộ trình học tập
          </Link>
        </li>
        {links.map(({ href, title }) => (
          <li key={href} className="inline-flex min-w-0 items-center gap-1">
            <ChevronRight size={13} className="shrink-0 text-[#637191]" aria-hidden="true" />
            <Link
              href={href}
              className="max-w-56 truncate rounded px-1.5 py-0.5 text-[#a6e3f7] transition-colors hover:bg-[#64c5eb]/12 hover:text-white"
              title={title}
            >
              {title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
