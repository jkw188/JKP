'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  pomodoroCategorySchema, type PomodoroCommand, type PomodoroStart, type PomodoroTimerState,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { PomodoroHistory } from './pomodoro-history';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';

type TimerReading = { timer: PomodoroTimerState; receivedAt: number; remaining: number };
type TimerMutation = { path: string; body?: PomodoroStart };

const focusFormSchema = z.object({ category: pomodoroCategorySchema.or(z.literal('')) });
const timerPath = '/pomodoro/timer';
const sessionsPath = '/pomodoro/sessions';

function formatRemaining(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const parts = hours > 0 ? [hours, minutes, seconds] : [minutes, seconds];
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

export function Pomodoro({ accountId, canWrite }: { accountId: string; canWrite: boolean }) {
  const router = useRouter();
  const [reading, setReading] = useState<TimerReading>();
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [commandError, setCommandError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const inFlight = useRef(false);
  const refreshQueued = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const form = useForm<z.infer<typeof focusFormSchema>>({
    resolver: zodResolver(focusFormSchema), defaultValues: { category: '' },
  });

  const updateTimer = useCallback(async function update(mutation?: TimerMutation) {
    if (inFlight.current) {
      if (!mutation) refreshQueued.current = true;
      return;
    }
    inFlight.current = true;
    setBusy(true);

    async function readTimer() {
      if (!mutation) return api<PomodoroTimerState>(timerPath);
      setCommandError('');
      try {
        const state = await api<PomodoroTimerState>(mutation.path, {
          method: 'POST',
          ...(mutation.body && {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mutation.body),
          }),
        });
        channel.current?.postMessage('refresh');
        return state;
      } catch (error) {
        setCommandError(apiMessage(error));
        return api<PomodoroTimerState>(timerPath);
      }
    }

    try {
      const timer = await readTimer();
      const { activeSession: active, serverNow } = timer;
      const remaining = active?.status === 'RUNNING'
        ? Date.parse(active.deadlineAt) - Date.parse(serverNow)
        : active?.remainingMilliseconds ?? 0;
      setReading({ timer, receivedAt: performance.now(), remaining });
      setRemaining(remaining);
      setSyncError('');
      setHistoryRevision(value => value + 1);
    } catch (error) {
      setSyncError(apiMessage(error));
      if (error instanceof ApiError && error.status === 401) router.replace('/login');
      if (error instanceof ApiError && error.status === 403) router.replace('/access-denied');
    } finally {
      inFlight.current = false;
      if (refreshQueued.current) {
        refreshQueued.current = false;
        void update();
      } else {
        setBusy(false);
      }
    }
  }, [router]);

  useEffect(() => {
    const sync = () => { void updateTimer(); };
    const syncVisible = () => {
      if (document.visibilityState === 'visible') sync();
    };
    const syncRestored = (event: PageTransitionEvent) => {
      if (event.persisted) syncVisible();
    };
    const bus = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`jkp:pomodoro:${accountId}`);
    channel.current = bus;
    bus?.addEventListener('message', syncVisible);
    document.addEventListener('visibilitychange', syncVisible);
    window.addEventListener('focus', syncVisible);
    window.addEventListener('pageshow', syncRestored);
    window.addEventListener('online', syncVisible);
    sync();
    return () => {
      bus?.close();
      channel.current = null;
      document.removeEventListener('visibilitychange', syncVisible);
      window.removeEventListener('focus', syncVisible);
      window.removeEventListener('pageshow', syncRestored);
      window.removeEventListener('online', syncVisible);
    };
  }, [accountId, updateTimer]);

  useEffect(() => {
    if (reading?.timer.activeSession?.status !== 'RUNNING') return;
    const currentRemaining = () => reading.remaining - (performance.now() - reading.receivedAt);
    const tick = () => setRemaining(Math.max(0, currentRemaining()));
    const interval = window.setInterval(tick, 200);
    const expiry = window.setTimeout(() => {
      window.clearInterval(interval);
      setRemaining(0);
      void updateTimer();
    }, Math.max(0, Math.ceil(currentRemaining())));
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(expiry);
    };
  }, [reading, updateTimer]);

  const timer = reading?.timer;
  const active = timer?.activeSession;
  const phase = active?.type ?? timer?.nextType;
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);

  function sendCommand(command: PomodoroCommand) {
    if (active && !disabled) void updateTimer({ path: `${sessionsPath}/${active.id}/${command}` });
  }

  function start(body: PomodoroStart) {
    if (!disabled) void updateTimer({ path: sessionsPath, body });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Pomodoro</h1>
      <section aria-label="Đồng hồ Pomodoro" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        {!timer && !syncError && <p role="status" className="text-sm text-slate-600">Đang tải đồng hồ…</p>}
        {timer && phase && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">{pomodoroTypeLabels[phase]}</h2>
              <p className="text-sm text-slate-600">{timer.focusInCycle}/4 phiên tập trung trong chu kỳ</p>
            </div>
            {active ? (
              <>
                <p role="timer" aria-label="Thời gian còn lại" className="text-5xl font-semibold tabular-nums tracking-tight text-teal-900 sm:text-6xl">
                  {formatRemaining(remaining)}
                </p>
                <p role="status" className="text-sm text-slate-600">
                  {active.status === 'PAUSED' ? 'Đang tạm dừng' : remaining > 0 ? 'Đang chạy' : 'Đang đồng bộ kết quả…'}
                  {active.type === 'FOCUS' && ` · ${active.category ?? ungroupedLabel}`}
                </p>
              </>
            ) : <p role="status" className="text-sm text-slate-600">Sẵn sàng bắt đầu</p>}
          </>
        )}
        {canWrite && active && (
          <div className="flex flex-wrap gap-2">
            {active.status === 'RUNNING'
              ? <Button type="button" disabled={disabled} onClick={() => sendCommand('pause')}>Tạm dừng</Button>
              : <Button type="button" disabled={disabled} onClick={() => sendCommand('resume')}>Tiếp tục</Button>}
            <Button type="button" variant="outline" disabled={disabled} onClick={() => sendCommand('stop')}>Dừng sớm</Button>
          </div>
        )}
        {canWrite && timer?.nextType === 'FOCUS' && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={form.handleSubmit(({ category }) => {
            start({ type: 'FOCUS', ...(category && { category }) });
          })}>
            <label className="text-sm font-medium">
              Nhóm tập trung
              <select {...form.register('category')} disabled={disabled}
                className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-3">
                <option value="">{ungroupedLabel}</option>
                {pomodoroCategorySchema.options.map(category => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <Button type="submit" disabled={disabled}>Bắt đầu tập trung</Button>
          </form>
        )}
        {canWrite && (timer?.nextType === 'SHORT_BREAK' || timer?.nextType === 'LONG_BREAK') && (
          <Button type="button" disabled={disabled} onClick={() => start({ type: timer.nextType })}>
            {timer.nextType === 'SHORT_BREAK' ? 'Bắt đầu nghỉ ngắn' : 'Bắt đầu nghỉ dài'}
          </Button>
        )}
        {commandError && <p role="alert" className="text-sm text-red-700">{commandError}</p>}
        {syncError && (
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-sm text-red-700">{syncError}</p>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void updateTimer()}>Tải lại đồng hồ</Button>
          </div>
        )}
      </section>
      <PomodoroHistory revision={historyRevision} />
    </div>
  );
}
