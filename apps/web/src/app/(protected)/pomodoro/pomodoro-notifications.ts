'use client';

import type { ActivePomodoroSession, PomodoroTimerState } from '@jkp/contracts';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';

export type NotificationState = NotificationPermission | 'unsupported';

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

/** Shows a desktop (OS) notification when a phase runs out. Every tab uses the same tag, so the OS keeps one. */
export function notifyPhaseEnd(session: ActivePomodoroSession, timer: PomodoroTimerState, autoContinue: boolean) {
  if (notificationState() !== 'granted') return;
  let title: string;
  let body: string;
  if (session.type === 'FOCUS') {
    const next = pomodoroTypeLabels[timer.focusInCycle === 3 ? 'LONG_BREAK' : 'SHORT_BREAK'].toLowerCase();
    title = 'Hết giờ tập trung';
    body = `Bạn đã hoàn tất ${Math.round(session.durationSeconds / 60)} phút · ${session.category ?? ungroupedLabel}. `
      + (autoContinue ? `Bắt đầu ${next} ngay bây giờ.` : `Đến giờ ${next}.`);
  } else {
    title = `Hết giờ ${pomodoroTypeLabels[session.type].toLowerCase()}`;
    body = autoContinue ? 'Phiên tập trung tiếp theo đã bắt đầu.' : 'Sẵn sàng cho phiên tập trung tiếp theo.';
  }
  try {
    const notification = new Notification(title, { body, tag: `jkp-pomodoro-${session.id}` });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Some platforms (e.g. Android Chrome) only allow notifications from a service worker.
  }
}
