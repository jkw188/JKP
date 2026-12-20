'use client';

import type { ActivePomodoroSession, PomodoroTimerState } from '@jkp/contracts';
import { formatPomodoroBlocks, pomodoroTypeLabels } from './pomodoro-labels';

export type NotificationState = NotificationPermission | 'unsupported';
export type CountdownSecond = 3 | 2 | 1;

const soundClaimKey = 'jkp:pomodoro:sound-claim';
const soundClaimWindowMs = 800;
const audioStaleMs = 400;

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/** Primes Web Audio during a user gesture so background countdown tones play reliably. */
export function unlockPomodoroAudio(): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  return ctx.state === 'running';
}

function claimSoundSlot(slotKey?: string): boolean {
  if (!slotKey || typeof window === 'undefined') return true;
  try {
    const now = Date.now();
    const raw = window.localStorage.getItem(soundClaimKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { key?: unknown; at?: unknown };
      if (parsed.key === slotKey && typeof parsed.at === 'number' && now - parsed.at < soundClaimWindowMs) {
        return false;
      }
    }
    window.localStorage.setItem(soundClaimKey, JSON.stringify({ key: slotKey, at: now }));
    return true;
  } catch {
    return true;
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
) {
  const startAt = ctx.currentTime + startOffset;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();

  oscillator.type = 'triangle';
  oscillator.frequency.setValueAtTime(frequency, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

function runWithAudioContext(play: (ctx: AudioContext) => void): boolean {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'running') {
    try {
      play(ctx);
      return true;
    } catch {
      return false;
    }
  }
  const requestedAt = Date.now();
  void ctx.resume().then(() => {
    if (ctx.state === 'running' && Date.now() - requestedAt < audioStaleMs) {
      try {
        play(ctx);
      } catch {
        // Ignore playback errors on restricted devices.
      }
    }
  }).catch(() => {});
  return false;
}

const countdownTones: Record<CountdownSecond, { frequency: number; duration: number; gain: number }> = {
  3: { frequency: 659.25, duration: 0.14, gain: 0.18 }, // E5
  2: { frequency: 783.99, duration: 0.14, gain: 0.2 },  // G5
  1: { frequency: 880.0, duration: 0.18, gain: 0.22 },  // A5
};

/** Plays an ascending 3-2-1 countdown beep via Web Audio API. Returns true if audio played immediately. */
export function playCountdownBeep(secondsLeft: CountdownSecond, claimKey?: string): boolean {
  if (!claimSoundSlot(claimKey)) return false;
  const tone = countdownTones[secondsLeft];
  return runWithAudioContext(ctx => {
    scheduleTone(ctx, tone.frequency, 0.01, tone.duration, tone.gain);
  });
}

/** Plays a two-tone completion chime when a Pomodoro phase ends. */
export function playPhaseEndSound(claimKey?: string): boolean {
  if (!claimSoundSlot(claimKey)) return false;
  return runWithAudioContext(ctx => {
    scheduleTone(ctx, 880.0, 0.01, 0.14, 0.2);   // A5
    scheduleTone(ctx, 1174.66, 0.14, 0.3, 0.22); // D6
  });
}

export function notificationState(): NotificationState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export async function requestNotifications(): Promise<NotificationState> {
  if (notificationState() !== 'default') return notificationState();
  try {
    return await Notification.requestPermission();
  } catch {
    return notificationState();
  }
}

export function formatCountdownWarning(
  session: ActivePomodoroSession,
  timer: PomodoroTimerState,
  autoContinue: boolean,
  secondsLeft: number,
): { title: string; body: string } {
  if (session.type === 'FOCUS') {
    const next = pomodoroTypeLabels[timer.focusInCycle === 3 ? 'LONG_BREAK' : 'SHORT_BREAK'].toLowerCase();
    return {
      title: `Còn ${secondsLeft} giây hết giờ tập trung`,
      body: `Phiên ${formatPomodoroBlocks(session.blocks)} sắp kết thúc. `
        + (autoContinue ? `Chuẩn bị chuyển sang ${next}.` : `Chuẩn bị ${next}.`),
    };
  }
  const current = pomodoroTypeLabels[session.type].toLowerCase();
  return {
    title: `Còn ${secondsLeft} giây hết giờ ${current}`,
    body: autoContinue
      ? 'Chuẩn bị bước vào phiên tập trung tiếp theo.'
      : 'Chuẩn bị quay lại phiên tập trung tiếp theo.',
  };
}

/** Shows a desktop (Windows/OS) notification when entering the final 3-second countdown. */
export function notifyCountdownWarning(
  session: ActivePomodoroSession,
  timer: PomodoroTimerState,
  autoContinue: boolean,
  secondsLeft: number,
  options?: { silent?: boolean },
): boolean {
  if (notificationState() !== 'granted') return false;
  const { title, body } = formatCountdownWarning(session, timer, autoContinue, secondsLeft);
  try {
    const notification = new Notification(title, {
      body,
      tag: `jkp-pomodoro-countdown-${session.id}`,
      silent: options?.silent ?? false,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    return true;
  } catch {
    // Some platforms (e.g. Android Chrome) only allow notifications from a service worker.
    return false;
  }
}

/** Shows a desktop (OS) notification when a phase runs out. Every tab uses the same tag, so the OS keeps one. */
export function notifyPhaseEnd(
  session: ActivePomodoroSession,
  timer: PomodoroTimerState,
  autoContinue: boolean,
  options?: { silent?: boolean },
) {
  if (notificationState() !== 'granted') return;
  let title: string;
  let body: string;
  if (session.type === 'FOCUS') {
    const next = pomodoroTypeLabels[timer.focusInCycle === 3 ? 'LONG_BREAK' : 'SHORT_BREAK'].toLowerCase();
    title = 'Hết giờ tập trung';
    body = `Bạn đã hoàn tất ${Math.round(session.durationSeconds / 60)} phút · ${formatPomodoroBlocks(session.blocks)}. `
      + (autoContinue ? `Bắt đầu ${next} ngay bây giờ.` : `Đến giờ ${next}.`);
  } else {
    title = `Hết giờ ${pomodoroTypeLabels[session.type].toLowerCase()}`;
    body = autoContinue ? 'Phiên tập trung tiếp theo đã bắt đầu.' : 'Sẵn sàng cho phiên tập trung tiếp theo.';
  }
  try {
    const notification = new Notification(title, {
      body,
      tag: `jkp-pomodoro-${session.id}`,
      silent: options?.silent ?? false,
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Some platforms (e.g. Android Chrome) only allow notifications from a service worker.
  }
}
