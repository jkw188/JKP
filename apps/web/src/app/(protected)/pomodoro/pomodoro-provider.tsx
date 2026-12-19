'use client';

import type {
  ActivePomodoroSession, PomodoroCategory, PomodoroCommand, PomodoroStart, PomodoroTimerState,
} from '@jkp/contracts';
import { PictureInPicture2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';
import {
  notificationState, notifyPhaseEnd, requestNotifications, type NotificationState,
} from './pomodoro-notifications';
import { usePomodoroPip, type PipMode } from './pomodoro-pip';

type TimerReading = { timer: PomodoroTimerState; receivedAt: number; remaining: number };
type TimerMutation = { path: string; body?: PomodoroStart };

const timerPath = '/pomodoro/timer';
const heartbeatPath = '/pomodoro/timer/heartbeat';
const sessionsPath = '/pomodoro/sessions';
const autoContinueKey = 'jkp:pomodoro:auto-continue';
const autoPipKey = 'jkp:pomodoro:auto-pip';
const reloadResumeKey = 'jkp:pomodoro:reload-resume';
const heartbeatIntervalMs = 30_000;
const tabRegistryRefreshMs = 10_000;
const tabStaleMs = 30_000;
const reloadResumeWindowMs = 15_000;

export function formatRemaining(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const parts = hours > 0 ? [hours, minutes, seconds] : [minutes, seconds];
  return parts.map(part => String(part).padStart(2, '0')).join(':');
}

function readTabRegistry(key: string, now: number): Record<string, number> {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object') return {};
    const live: Record<string, number> = {};
    for (const [id, seenAt] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof seenAt === 'number' && now - seenAt <= tabStaleMs) live[id] = seenAt;
    }
    return live;
  } catch {
    return {};
  }
}

function writeTabRegistry(key: string, registry: Record<string, number>) {
  try {
    if (Object.keys(registry).length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(registry));
  } catch {
    // Storage may be unavailable in restricted browsing modes.
  }
}

export type PomodoroContextValue = {
  accountId: string;
  canWrite: boolean;
  timer: PomodoroTimerState | undefined;
  active: ActivePomodoroSession | null | undefined;
  remaining: number;
  busy: boolean;
  syncError: string;
  commandError: string;
  historyRevision: number;
  autoContinue: boolean;
  toggleAutoContinue: (value: boolean) => void;
  autoPip: boolean;
  toggleAutoPip: (value: boolean) => void;
  notifications: NotificationState;
  enableNotifications: () => Promise<void>;
  pip: { mode: PipMode | null; isOpen: boolean; error: string; toggle: () => Promise<void> };
  selectedCategory: PomodoroCategory | '';
  setSelectedCategory: (category: PomodoroCategory | '') => void;
  sendCommand: (command: PomodoroCommand) => void;
  start: (body: PomodoroStart) => void;
  startNext: () => void;
  refresh: () => void;
};

const PomodoroContext = createContext<PomodoroContextValue | null>(null);

export function usePomodoro(): PomodoroContextValue {
  const value = useContext(PomodoroContext);
  if (!value) throw new Error('usePomodoro must be used within PomodoroProvider');
  return value;
}

export function PomodoroProvider({
  accountId, canWrite, children,
}: { accountId: string; canWrite: boolean; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [reading, setReading] = useState<TimerReading>();
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [commandError, setCommandError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [autoContinue, setAutoContinue] = useState(true);
  const [autoPip, setAutoPip] = useState(true);
  const [notifications, setNotifications] = useState<NotificationState>('unsupported');
  const [pipError, setPipError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PomodoroCategory | ''>('');

  const inFlight = useRef(false);
  const refreshQueued = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const autoContinueRef = useRef(autoContinue);
  autoContinueRef.current = autoContinue;
  const autoPipRef = useRef(autoPip);
  autoPipRef.current = autoPip;
  const notified = useRef(new Set<string>());
  const dismissedPipSessionId = useRef<string | null>(null);
  const activeRef = useRef<ActivePomodoroSession | null | undefined>(undefined);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const tabIdRef = useRef('');
  const reloadResumeChecked = useRef(false);

  const applyTimer = useCallback((timer: PomodoroTimerState) => {
    const { activeSession: active, serverNow } = timer;
    const nextRemaining = active?.status === 'RUNNING'
      ? Date.parse(active.deadlineAt) - Date.parse(serverNow)
      : active?.remainingMilliseconds ?? 0;
    setReading({ timer, receivedAt: performance.now(), remaining: nextRemaining });
    setRemaining(nextRemaining);
    setSyncError('');
    setHistoryRevision(value => value + 1);
  }, []);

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
      applyTimer(timer);
      // If this tab just reloaded (F5), our own pagehide paused focus — resume it transparently.
      if (!reloadResumeChecked.current && canWrite) {
        reloadResumeChecked.current = true;
        try {
          const raw = window.sessionStorage.getItem(reloadResumeKey);
          window.sessionStorage.removeItem(reloadResumeKey);
          if (raw) {
            const saved = JSON.parse(raw) as { id?: unknown; at?: unknown };
            const active = timer.activeSession;
            if (active?.status === 'PAUSED' && active.type === 'FOCUS'
              && saved.id === active.id && typeof saved.at === 'number'
              && Date.now() - saved.at < reloadResumeWindowMs) {
              const resumed = await api<PomodoroTimerState>(`${sessionsPath}/${active.id}/resume`, { method: 'POST' });
              channel.current?.postMessage('refresh');
              applyTimer(resumed);
            }
          }
        } catch {
          // Ignore malformed sessionStorage entries or transient resume failures.
        }
      }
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
  }, [applyTimer, canWrite, router]);

  useEffect(() => {
    setAutoContinue(window.localStorage.getItem(autoContinueKey) !== 'false');
    setAutoPip(window.localStorage.getItem(autoPipKey) !== 'false');
    setNotifications(notificationState());
  }, []);

  // Cross-tab sync + focus/online refresh.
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
    bus?.addEventListener('message', sync);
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

  // Live tab registry + instant pause when the LAST JKP tab closes while focus is running.
  useEffect(() => {
    const registryKey = `jkp:pomodoro:tabs:${accountId}`;
    const tabId = tabIdRef.current || (typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
    tabIdRef.current = tabId;

    const markAlive = () => {
      const now = Date.now();
      const registry = readTabRegistry(registryKey, now);
      registry[tabId] = now;
      writeTabRegistry(registryKey, registry);
    };

    const handlePageHide = () => {
      const now = Date.now();
      const registry = readTabRegistry(registryKey, now);
      delete registry[tabId];
      writeTabRegistry(registryKey, registry);

      const remainingTabs = Object.keys(registry).length;
      const current = activeRef.current;
      if (remainingTabs === 0 && canWrite && current?.status === 'RUNNING' && current.type === 'FOCUS') {
        try {
          window.sessionStorage.setItem(reloadResumeKey, JSON.stringify({ id: current.id, at: now }));
        } catch {
          // Ignore storage errors.
        }
        // Keepalive survives tab close so reopening JKP immediately shows the paused focus session.
        void fetch(`/api${sessionsPath}/${current.id}/pause`, {
          method: 'POST', keepalive: true, credentials: 'same-origin',
        }).catch(() => {});
      }
    };

    markAlive();
    const interval = window.setInterval(markAlive, tabRegistryRefreshMs);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', handlePageHide);
      const now = Date.now();
      const registry = readTabRegistry(registryKey, now);
      delete registry[tabId];
      writeTabRegistry(registryKey, registry);
    };
  }, [accountId, canWrite]);

  // Countdown tick + auto-continue + OS notification when phase completes.
  useEffect(() => {
    if (!reading) return;
    const { timer, remaining: startRemaining, receivedAt } = reading;
    const session = timer.activeSession;
    if (session?.status !== 'RUNNING') return;
    const currentRemaining = () => startRemaining - (performance.now() - receivedAt);
    const tick = () => setRemaining(Math.max(0, currentRemaining()));
    const interval = window.setInterval(tick, 200);
    const expiry = window.setTimeout(() => {
      window.clearInterval(interval);
      setRemaining(0);
      const autoNext = canWrite && autoContinueRef.current;
      if (!notified.current.has(session.id)) {
        notified.current.add(session.id);
        notifyPhaseEnd(session, timer, autoNext);
      }
      // The server only continues if this session is the latest one and just completed, so every tab may ask.
      void updateTimer(autoNext ? { path: `${sessionsPath}/${session.id}/continue` } : undefined);
    }, Math.max(0, Math.ceil(currentRemaining())));
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(expiry);
    };
  }, [reading, updateTimer, canWrite]);

  const timer = reading?.timer;
  const active = timer?.activeSession;
  activeRef.current = active;
  const phase = active?.type ?? timer?.nextType;
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);
  const statusText = active
    ? active.status === 'PAUSED' ? 'Đang tạm dừng' : remaining > 0 ? 'Đang chạy' : 'Đang đồng bộ kết quả…'
    : 'Sẵn sàng bắt đầu';

  // Server heartbeat while a FOCUS session is running (handles computer shutdown / crash / sleep).
  const activeId = active?.id;
  const activeStatus = active?.status;
  const activeType = active?.type;
  useEffect(() => {
    if (!canWrite || activeStatus !== 'RUNNING' || activeType !== 'FOCUS') return;
    const ping = () => {
      void api<PomodoroTimerState>(heartbeatPath, { method: 'POST' })
        .then(state => {
          if (state.activeSession?.id !== activeId || state.activeSession?.status !== 'RUNNING') {
            applyTimer(state);
          }
        })
        .catch(() => {});
    };
    ping();
    const interval = window.setInterval(ping, heartbeatIntervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') ping();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [canWrite, activeId, activeStatus, activeType, applyTimer]);

  // Reset PiP dismissal when a different session becomes active.
  useEffect(() => {
    if (activeId && dismissedPipSessionId.current && dismissedPipSessionId.current !== activeId) {
      dismissedPipSessionId.current = null;
    }
  }, [activeId]);

  const handleUserClosePip = useCallback(() => {
    dismissedPipSessionId.current = activeRef.current?.id ?? '__closed__';
  }, []);

  const pip = usePomodoroPip({
    title: phase ? pomodoroTypeLabels[phase] : 'Pomodoro',
    time: formatRemaining(active ? remaining : 0),
    detail: active?.type === 'FOCUS' ? `${statusText} · ${active.category ?? ungroupedLabel}` : statusText,
  }, handleUserClosePip);

  const pipOpenRef = useRef(pip.isOpen);
  pipOpenRef.current = pip.isOpen;
  const pipModeRef = useRef(pip.mode);
  pipModeRef.current = pip.mode;

  const tryAutoOpenPip = useCallback(() => {
    if (!autoPipRef.current || !pipModeRef.current || pipOpenRef.current) return;
    const current = activeRef.current;
    if (current?.status !== 'RUNNING') return;
    if (dismissedPipSessionId.current === current.id) return;
    void pip.open().catch(() => {
      // Browsers require a user gesture to open PiP; ignore silent auto-open rejections.
    });
  }, [pip]);

  // Auto-open PiP when clicking a link to another JKP page (has a valid user gesture),
  // and best-effort on tab switch / app switch / Chrome MediaSession enterpictureinpicture.
  useEffect(() => {
    if (!autoPip || !pip.mode || activeStatus !== 'RUNNING') return;

    const onClickCapture = (event: MouseEvent) => {
      if (!event.isTrusted || pipOpenRef.current) return;
      const target = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(target instanceof HTMLAnchorElement)) return;
      if (target.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      try {
        const url = new URL(target.href, window.location.href);
        if (url.origin !== window.location.origin) return;
        // Leaving /pomodoro for another JKP page: open PiP using this click gesture.
        if (pathnameRef.current === '/pomodoro' && url.pathname !== '/pomodoro') {
          tryAutoOpenPip();
        }
      } catch {
        // Ignore invalid URLs.
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') tryAutoOpenPip();
    };
    const onBlur = () => {
      tryAutoOpenPip();
    };

    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);

    let registeredMediaSession = false;
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => {
          tryAutoOpenPip();
        });
        registeredMediaSession = true;
      } catch {
        // Not all browsers support the enterpictureinpicture media session action.
      }
    }

    return () => {
      document.removeEventListener('click', onClickCapture, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      if (registeredMediaSession && typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, null);
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [autoPip, pip.mode, activeStatus, tryAutoOpenPip]);

  const sendCommand = useCallback((command: PomodoroCommand) => {
    const current = activeRef.current;
    if (current && !disabled) void updateTimer({ path: `${sessionsPath}/${current.id}/${command}` });
  }, [disabled, updateTimer]);

  const start = useCallback((body: PomodoroStart) => {
    if (disabled) return;
    dismissedPipSessionId.current = null;
    // Ask while we still have the click's user activation; browsers ignore prompts without one.
    if (notifications === 'default') void requestNotifications().then(setNotifications);
    void updateTimer({ path: sessionsPath, body });
  }, [disabled, notifications, updateTimer]);

  const startNext = useCallback(() => {
    if (!timer?.nextType) return;
    start(timer.nextType === 'FOCUS'
      ? { type: 'FOCUS', ...(selectedCategory && { category: selectedCategory }) }
      : { type: timer.nextType });
  }, [timer?.nextType, selectedCategory, start]);

  const toggleAutoContinue = useCallback((value: boolean) => {
    setAutoContinue(value);
    window.localStorage.setItem(autoContinueKey, String(value));
  }, []);

  const toggleAutoPip = useCallback((value: boolean) => {
    setAutoPip(value);
    window.localStorage.setItem(autoPipKey, String(value));
    if (value) dismissedPipSessionId.current = null;
  }, []);

  const enableNotifications = useCallback(async () => {
    setNotifications(await requestNotifications());
  }, []);

  const togglePip = useCallback(async () => {
    setPipError('');
    if (pip.isOpen) {
      dismissedPipSessionId.current = activeRef.current?.id ?? '__closed__';
      pip.close();
      return;
    }
    dismissedPipSessionId.current = null;
    try {
      await pip.open();
    } catch {
      setPipError('Trình duyệt không cho mở cửa sổ nổi. Hãy thử lại.');
    }
  }, [pip]);

  const refresh = useCallback(() => {
    void updateTimer();
  }, [updateTimer]);

  const nextLabel = timer?.nextType === 'FOCUS' ? 'Bắt đầu tập trung'
    : timer?.nextType === 'SHORT_BREAK' ? 'Bắt đầu nghỉ ngắn' : 'Bắt đầu nghỉ dài';

  const pipContent = pip.container && createPortal(
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-teal-50 p-3 text-center">
      <p className="text-sm font-semibold text-teal-800">{phase ? pomodoroTypeLabels[phase] : 'Pomodoro'}</p>
      <p role="timer" className="text-5xl font-semibold tabular-nums tracking-tight text-teal-900">
        {formatRemaining(active ? remaining : 0)}
      </p>
      <p className="text-xs text-slate-600">
        {statusText}{active?.type === 'FOCUS' && ` · ${active.category ?? ungroupedLabel}`}
      </p>
      {canWrite && (
        <div className="flex flex-wrap justify-center gap-2">
          {active ? (
            <>
              {active.status === 'RUNNING'
                ? <Button type="button" className="min-h-9 px-3" disabled={disabled} onClick={() => sendCommand('pause')}>Tạm dừng</Button>
                : <Button type="button" className="min-h-9 px-3" disabled={disabled} onClick={() => sendCommand('resume')}>Tiếp tục</Button>}
              <Button type="button" variant="outline" className="min-h-9 px-3" disabled={disabled} onClick={() => sendCommand('stop')}>Dừng sớm</Button>
            </>
          ) : timer?.nextType && (
            <Button type="button" className="min-h-9 px-3" disabled={disabled} onClick={startNext}>{nextLabel}</Button>
          )}
        </div>
      )}
    </div>,
    pip.container,
  );

  // In-app floating mini-clock when browsing other JKP pages without OS PiP open.
  const showInAppFloat = pathname !== '/pomodoro' && Boolean(active) && !pip.isOpen;

  const value: PomodoroContextValue = {
    accountId, canWrite, timer, active, remaining, busy, syncError, commandError, historyRevision,
    autoContinue, toggleAutoContinue, autoPip, toggleAutoPip, notifications, enableNotifications,
    pip: { mode: pip.mode, isOpen: pip.isOpen, error: pipError, toggle: togglePip },
    selectedCategory, setSelectedCategory, sendCommand, start, startNext, refresh,
  };

  return (
    <PomodoroContext.Provider value={value}>
      {children}
      {pipContent}
      {showInAppFloat && active && (
        <aside aria-label="Đồng hồ Pomodoro thu nhỏ"
          className="fixed right-4 bottom-4 z-40 flex items-center gap-3 rounded-xl border border-teal-200 bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur">
          <Link href="/pomodoro" className="min-w-0">
            <p className="text-xs font-medium text-teal-800">{pomodoroTypeLabels[active.type]}</p>
            <p role="timer" className="text-xl font-semibold tabular-nums leading-tight text-teal-900">
              {formatRemaining(remaining)}
            </p>
          </Link>
          <div className="flex items-center gap-1.5">
            {canWrite && (
              active.status === 'RUNNING'
                ? <Button type="button" variant="outline" className="min-h-8 px-2.5 text-xs" disabled={disabled} onClick={() => sendCommand('pause')}>Tạm dừng</Button>
                : <Button type="button" className="min-h-8 px-2.5 text-xs" disabled={disabled} onClick={() => sendCommand('resume')}>Tiếp tục</Button>
            )}
            {pip.mode && (
              <Button type="button" variant="outline" className="min-h-8 px-2 text-xs"
                title="Mở cửa sổ nổi luôn nằm trên cùng"
                aria-label="Mở cửa sổ nổi"
                onClick={() => void togglePip()}>
                <PictureInPicture2 aria-hidden className="size-4" />
              </Button>
            )}
          </div>
        </aside>
      )}
    </PomodoroContext.Provider>
  );
}
