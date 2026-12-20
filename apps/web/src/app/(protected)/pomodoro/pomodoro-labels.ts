import type { PomodoroBlockRef, PomodoroType } from '@jkp/contracts';

export const pomodoroTypeLabels: Record<PomodoroType, string> = {
  FOCUS: 'Tập trung',
  SHORT_BREAK: 'Nghỉ ngắn',
  LONG_BREAK: 'Nghỉ dài',
};

export const ungroupedLabel = 'Không gắn Block';

export function formatPomodoroBlocks(blocks: PomodoroBlockRef[]): string {
  if (blocks.length === 0) return ungroupedLabel;
  return blocks.map(block => block.code).join(' / ');
}

export function formatPomodoroDuration(milliseconds: number): string {
  const totalSeconds = Math.floor(milliseconds / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours} giờ ${minutes} phút`;
  if (minutes > 0) return seconds > 0 ? `${minutes} phút ${seconds} giây` : `${minutes} phút`;
  return `${seconds} giây`;
}
