'use client';

import { Glyph } from '@/components/ui/glyph';
import { useOptionalPomodoro } from './pomodoro/pomodoro-provider';

export function HeaderPipButton() {
  const pomodoro = useOptionalPomodoro();
  if (!pomodoro?.pip.mode) return null;

  return (
    <button
      type="button"
      className={`icon-circle-btn ${pomodoro.pip.isOpen ? 'border-[#64c5eb] bg-[#64c5eb]/14 text-[#64c5eb]' : ''}`}
      onClick={() => void pomodoro.pip.toggle()}
      aria-pressed={pomodoro.pip.isOpen}
      title="Bật/Tắt cửa sổ nổi Pomodoro (PiP)"
      aria-label="Bật/Tắt cửa sổ nổi Pomodoro"
    >
      <Glyph name="window" />
    </button>
  );
}
