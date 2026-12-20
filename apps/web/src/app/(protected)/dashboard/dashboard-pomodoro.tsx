'use client';

import type { EffectivePreferences } from '@jkp/contracts';
import { Glyph } from '@/components/ui/glyph';
import { Pause, Play } from 'lucide-react';
import Link from 'next/link';
import { pomodoroTypeLabels } from '../pomodoro/pomodoro-labels';
import { formatRemaining, useOptionalPomodoro } from '../pomodoro/pomodoro-provider';

export function DashboardPomodoro({ preferences }: { preferences: EffectivePreferences }) {
  const pomodoro = useOptionalPomodoro();
  if (!pomodoro) return null;

  const { canWrite, timer, active, remaining, busy, syncError, pip, sendCommand, startNext } = pomodoro;
  const phase = active?.type ?? timer?.nextType ?? 'FOCUS';
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);
  const { focusMinutes, shortBreakMinutes, longBreakMinutes } = preferences;
  const minutes = { FOCUS: focusMinutes, SHORT_BREAK: shortBreakMinutes, LONG_BREAK: longBreakMinutes }[phase];
  const plannedMs = (active?.durationSeconds ?? minutes * 60) * 1000;
  const ratio = active && plannedMs > 0 ? Math.max(0, Math.min(1, remaining / plannedMs)) : 1;
  const circumference = 364.4;
  const dashOffset = circumference * (1 - ratio);
  const focusInCycle = timer?.focusInCycle ?? 0;

  const statusLabel = active
    ? active.status === 'PAUSED'
      ? 'Tạm dừng'
      : 'Đang chạy'
    : pomodoroTypeLabels[phase];

  const displayTime = formatRemaining(active ? remaining : plannedMs);

  return (
    <article className="card focus-card flex h-full flex-col">
      <div className="dash-head">
        <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-[-0.02em] text-[#f1f5fb]">
          <Glyph name="timer" />
          Pomodoro
        </h2>
        <div className="ml-auto flex items-center gap-1">
          {pip.mode && (
            <button
              type="button"
              onClick={() => void pip.toggle()}
              title="Cửa sổ nổi Pomodoro"
              aria-label="Cửa sổ nổi Pomodoro"
              className="dash-icon"
            >
              <Glyph name="pip" />
            </button>
          )}
          <Link
            href="/pomodoro"
            title="Chi tiết Pomodoro"
            aria-label="Chi tiết Pomodoro"
            className="dash-icon"
          >
            <Glyph name="arrow" />
          </Link>
        </div>
      </div>

      <div className="focus-content">
        <div className="dial">
          <svg viewBox="0 0 136 136" fill="none" className="size-full" aria-hidden="true">
            <defs>
              <linearGradient id="dashDialLight" x1="0" y1="0" x2="1" y2="1">
                <stop stopColor="#6990ff" />
                <stop offset=".54" stopColor="#39daff" />
                <stop offset="1" stopColor="#7bffea" />
              </linearGradient>
            </defs>
            <circle cx="68" cy="68" r="65" stroke="#406480" strokeWidth="3" pathLength="120" strokeDasharray=".35 1.65" />
            <circle cx="68" cy="68" r="58" stroke="#243953" strokeWidth="5" />
            <circle
              cx="68"
              cy="68"
              r="58"
              stroke="url(#dashDialLight)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="dial-arc"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <div className="dial-digits" style={displayTime.length > 5 ? { fontSize: '15cqw' } : undefined}>
              {displayTime}
            </div>
            <div className="dial-status">{statusLabel}</div>
          </div>
        </div>

        <div className="session-controls">
          <div className="text-xs text-[#a2b0cc]">
            Phiên <strong className="font-mono text-white">{focusInCycle} / 4</strong>
          </div>
          <div className="session-steps" aria-hidden="true">
            {[0, 1, 2, 3].map(idx => (
              <span
                key={idx}
                className={`h-1 flex-1 rounded-full ${
                  idx < focusInCycle
                    ? 'bg-[#54d7ff] shadow-[0_0_8px_rgba(84,215,255,0.45)]'
                    : 'bg-[#243953]'
                }`}
              />
            ))}
          </div>
          {canWrite && (
            <div className="session-buttons">
              {active ? (
                <>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => sendCommand(active.status === 'RUNNING' ? 'pause' : 'resume')}
                    title={active.status === 'RUNNING' ? 'Tạm dừng' : 'Tiếp tục'}
                    aria-label={active.status === 'RUNNING' ? 'Tạm dừng' : 'Tiếp tục'}
                    className="dial-start disabled:opacity-55"
                  >
                    {active.status === 'RUNNING' ? <Pause size={15} aria-hidden="true" /> : <Play fill="currentColor" size={20} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => sendCommand('stop')}
                    title="Dừng sớm"
                    aria-label="Dừng sớm"
                    className="reset disabled:opacity-55"
                  >
                    <Glyph name="reset" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={startNext}
                  title="Bắt đầu Pomodoro"
                  aria-label="Bắt đầu Pomodoro"
                  className="dial-start disabled:opacity-55"
                >
                  <Play fill="currentColor" size={20} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          <span className="presets">{focusMinutes} / {shortBreakMinutes} / {longBreakMinutes} phút</span>
        </div>
      </div>
    </article>
  );
}
