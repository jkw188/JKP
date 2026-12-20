'use client';

import type {
  ActivePomodoroSession, EffectivePreferences, PomodoroBlockRef, PomodoroCommand, PomodoroStart, PomodoroTimerState,
} from '@jkp/contracts';
import { Pause, PictureInPicture2, Play, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CityParticles } from '@/components/city-particles';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { api, ApiError, apiMessage } from '@/lib/api';
import { formatPomodoroBlocks } from './pomodoro-labels';
import {
  formatCountdownWarning, notificationState, notifyCountdownWarning, notifyPhaseEnd,
  playCountdownBeep, playPhaseEndSound, requestNotifications, unlockPomodoroAudio,
  type CountdownSecond, type NotificationState,
} from './pomodoro-notifications';
import { usePomodoroPip, type PipMode } from './pomodoro-pip';

type TimerReading = { timer: PomodoroTimerState; receivedAt: number; remaining: number };
type TimerMutation = { path: string; method?: 'POST' | 'PATCH'; body?: object };

const timerPath = '/pomodoro/timer';
const blocksPath = '/pomodoro/blocks';
const heartbeatPath = '/pomodoro/timer/heartbeat';
const sessionsPath = '/pomodoro/sessions';
const autoContinueKey = 'jkp:pomodoro:auto-continue';
const autoPipKey = 'jkp:pomodoro:auto-pip';
const countdownSoundKey = 'jkp:pomodoro:countdown-sound';
const reloadResumeKey = 'jkp:pomodoro:reload-resume';
const countdownWarningMs = 3_000;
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
  displayTime: string;
  busy: boolean;
  syncError: string;
  commandError: string;
  historyRevision: number;
  autoContinue: boolean;
  toggleAutoContinue: (value: boolean) => void;
  autoPip: boolean;
  toggleAutoPip: (value: boolean) => void;
  countdownSound: boolean;
  toggleCountdownSound: (value: boolean) => void;
  notifications: NotificationState;
  enableNotifications: () => Promise<void>;
  pip: { mode: PipMode | null; isOpen: boolean; error: string; toggle: () => Promise<void> };
  blocks: PomodoroBlockRef[];
  selectedBlockIds: string[];
  setSelectedBlockIds: (blockIds: string[]) => void;
  toggleSelectedBlock: (blockId: string) => void;
  updateSessionBlocks: (sessionId: string, blockIds: string[]) => void;
  refreshBlocks: () => void;
  sendCommand: (command: PomodoroCommand) => void;
  start: (body: PomodoroStart) => void;
  startNext: () => void;
  refresh: () => void;
};

const PomodoroContext = createContext<PomodoroContextValue | null>(null);

export function useOptionalPomodoro(): PomodoroContextValue | null {
  return useContext(PomodoroContext);
}

export function usePomodoro(): PomodoroContextValue {
  const value = useContext(PomodoroContext);
  if (!value) throw new Error('usePomodoro must be used within PomodoroProvider');
  return value;
}

export function PomodoroProvider({
  accountId, canWrite, preferences, children,
}: { accountId: string; canWrite: boolean; preferences: EffectivePreferences; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [reading, setReading] = useState<TimerReading>();
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [commandError, setCommandError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [autoContinue, setAutoContinue] = useState(true);
  const [autoPip, setAutoPip] = useState(true);
  const [countdownSound, setCountdownSound] = useState(true);
  const [notifications, setNotifications] = useState<NotificationState>('unsupported');
  const [pipError, setPipError] = useState('');
  const [blocks, setBlocks] = useState<PomodoroBlockRef[]>([]);
  const [selectedBlockIds, setSelectedBlockIdsState] = useState<string[]>([]);

  const inFlight = useRef(false);
  const refreshQueued = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const autoContinueRef = useRef(autoContinue);
  autoContinueRef.current = autoContinue;
  const autoPipRef = useRef(autoPip);
  autoPipRef.current = autoPip;
  const countdownSoundRef = useRef(countdownSound);
  countdownSoundRef.current = countdownSound;
  const notified = useRef(new Set<string>());
  const countdownBeeped = useRef(new Set<string>());
  const countdownWarned = useRef(new Set<string>());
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
          method: mutation.method ?? 'POST',
          ...(mutation.body && {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(mutation.body),
          }),
        });
        channel.current?.postMessage('refresh');
        return state;
      } catch (error) {
        const message = apiMessage(error);
        setCommandError(message);
        toast.error(message);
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
  }, [applyTimer, canWrite, router, toast]);

  const loadBlocks = useCallback(() => {
    void api<{ items: PomodoroBlockRef[] }>(blocksPath)
      .then(({ items }) => {
        setBlocks(items);
        const valid = new Set(items.map(item => item.id));
        setSelectedBlockIdsState(prev => prev.filter(id => valid.has(id)));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setAutoContinue(window.localStorage.getItem(autoContinueKey) !== 'false');
    setAutoPip(window.localStorage.getItem(autoPipKey) !== 'false');
    setCountdownSound(window.localStorage.getItem(countdownSoundKey) !== 'false');
    setNotifications(notificationState());
    try {
      const raw = window.localStorage.getItem(`jkp:pomodoro:blocks:${accountId}`);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSelectedBlockIdsState(parsed.filter((item): item is string => typeof item === 'string'));
        }
      }
    } catch {
      // Ignore storage errors.
    }
    loadBlocks();
  }, [accountId, loadBlocks]);

  useEffect(() => {
    if (pathname === '/pomodoro') loadBlocks();
  }, [pathname, loadBlocks]);

  // Unlock Web Audio on the first user interaction so 3-2-1 countdown audio works even after page reload.
  useEffect(() => {
    const unlock = () => {
      if (unlockPomodoroAudio()) {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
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

  // Countdown tick + 3-second audio/Windows notification warning + auto-continue + phase-end notification.
  useEffect(() => {
    if (!reading) return;
    const { timer, remaining: startRemaining, receivedAt } = reading;
    const session = timer.activeSession;
    if (session?.status !== 'RUNNING') return;

    const currentRemaining = () => startRemaining - (performance.now() - receivedAt);
    const triggerCountdownStep = (secondsLeft: CountdownSecond) => {
      if (currentRemaining() <= 0) return;

      let playedAudio = false;
      const stepKey = `${session.id}:${secondsLeft}`;
      if (!countdownBeeped.current.has(stepKey)) {
        countdownBeeped.current.add(stepKey);
        if (countdownSoundRef.current) {
          playedAudio = playCountdownBeep(secondsLeft, stepKey);
        }
      }

      if (!countdownWarned.current.has(session.id)) {
        countdownWarned.current.add(session.id);
        const autoNext = canWrite && autoContinueRef.current;
        const warning = formatCountdownWarning(session, timer, autoNext, secondsLeft);
        notifyCountdownWarning(session, timer, autoNext, secondsLeft, {
          silent: playedAudio || !countdownSoundRef.current,
        });
        toast.info(`${warning.title} — ${warning.body}`);
      }
    };

    const tick = () => {
      const rem = Math.max(0, currentRemaining());
      setRemaining(rem);
      if (rem > 0 && rem <= countdownWarningMs) {
        const sec = Math.ceil(rem / 1_000);
        if (sec === 3 || sec === 2 || sec === 1) {
          triggerCountdownStep(sec);
        }
      }
    };

    const initialRemaining = currentRemaining();
    const countdownTimeouts: number[] = [];
    for (const sec of [3, 2, 1] as const) {
      if (initialRemaining > (sec - 1) * 1_000) {
        const delay = Math.max(0, Math.ceil(initialRemaining - sec * 1_000));
        countdownTimeouts.push(window.setTimeout(() => triggerCountdownStep(sec), delay));
      }
    }

    const interval = window.setInterval(tick, 200);
    const expiry = window.setTimeout(() => {
      window.clearInterval(interval);
      for (const id of countdownTimeouts) window.clearTimeout(id);
      setRemaining(0);
      const autoNext = canWrite && autoContinueRef.current;
      if (!notified.current.has(session.id)) {
        notified.current.add(session.id);
        const playedEnd = countdownSoundRef.current
          ? playPhaseEndSound(`${session.id}:end`)
          : false;
        notifyPhaseEnd(session, timer, autoNext, {
          silent: playedEnd || !countdownSoundRef.current,
        });
      }
      // The server only continues if this session is the latest one and just completed, so every tab may ask.
      void updateTimer(autoNext ? { path: `${sessionsPath}/${session.id}/continue` } : undefined);
    }, Math.max(0, Math.ceil(initialRemaining)));

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(expiry);
      for (const id of countdownTimeouts) window.clearTimeout(id);
    };
  }, [reading, updateTimer, canWrite, toast]);

  const timer = reading?.timer;
  const active = timer?.activeSession;
  activeRef.current = active;
  const phase = active?.type ?? timer?.nextType;
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);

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

  const pipModeLabel =
    phase === 'FOCUS' ? 'FOCUS'
    : phase === 'SHORT_BREAK' ? 'SHORT BREAK'
    : phase === 'LONG_BREAK' ? 'LONG BREAK'
    : 'FOCUS';

  const pipBlockLabel =
    active?.type === 'FOCUS'
      ? formatPomodoroBlocks(active.blocks)
      : !active && phase === 'FOCUS' && selectedBlockIds.length > 0
        ? formatPomodoroBlocks(blocks.filter(block => selectedBlockIds.includes(block.id)))
        : '';

  const plannedMs = (active?.durationSeconds ?? 0) * 1000;
  const nextMinutes = phase === 'SHORT_BREAK' ? preferences.shortBreakMinutes
    : phase === 'LONG_BREAK' ? preferences.longBreakMinutes : preferences.focusMinutes;
  const displayTime = formatRemaining(active ? remaining : nextMinutes * 60_000);
  const pipRatio = active && plannedMs > 0 ? Math.max(0, Math.min(1, remaining / plannedMs)) : 1;

  const pip = usePomodoroPip({
    title: pipModeLabel,
    time: displayTime,
    detail: pipBlockLabel,
    ratio: pipRatio,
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
    unlockPomodoroAudio();
    const current = activeRef.current;
    if (current && !disabled) void updateTimer({ path: `${sessionsPath}/${current.id}/${command}` });
  }, [disabled, updateTimer]);

  const start = useCallback((body: PomodoroStart) => {
    if (disabled) return;
    unlockPomodoroAudio();
    dismissedPipSessionId.current = null;
    // Ask while we still have the click's user activation; browsers ignore prompts without one.
    if (notifications === 'default') void requestNotifications().then(setNotifications);
    void updateTimer({ path: sessionsPath, body });
  }, [disabled, notifications, updateTimer]);

  const setSelectedBlockIds = useCallback((blockIds: string[]) => {
    const unique = [...new Set(blockIds)];
    setSelectedBlockIdsState(unique);
    try {
      window.localStorage.setItem(`jkp:pomodoro:blocks:${accountId}`, JSON.stringify(unique));
    } catch {
      // Ignore storage errors.
    }
  }, [accountId]);

  const toggleSelectedBlock = useCallback((blockId: string) => {
    setSelectedBlockIdsState(prev => {
      const next = prev.includes(blockId) ? prev.filter(id => id !== blockId) : [...prev, blockId];
      try {
        window.localStorage.setItem(`jkp:pomodoro:blocks:${accountId}`, JSON.stringify(next));
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }, [accountId]);

  const updateSessionBlocks = useCallback((sessionId: string, blockIds: string[]) => {
    if (disabled) return;
    void updateTimer({ path: `${sessionsPath}/${sessionId}/blocks`, method: 'PATCH', body: { blockIds } });
  }, [disabled, updateTimer]);

  const startNext = useCallback(() => {
    if (!timer?.nextType) return;
    start(timer.nextType === 'FOCUS'
      ? { type: 'FOCUS', ...(selectedBlockIds.length > 0 && { blockIds: selectedBlockIds }) }
      : { type: timer.nextType });
  }, [timer?.nextType, selectedBlockIds, start]);

  const toggleAutoContinue = useCallback((value: boolean) => {
    setAutoContinue(value);
    window.localStorage.setItem(autoContinueKey, String(value));
  }, []);

  const toggleAutoPip = useCallback((value: boolean) => {
    setAutoPip(value);
    window.localStorage.setItem(autoPipKey, String(value));
    if (value) dismissedPipSessionId.current = null;
  }, []);

  const toggleCountdownSound = useCallback((value: boolean) => {
    setCountdownSound(value);
    window.localStorage.setItem(countdownSoundKey, String(value));
    if (value) unlockPomodoroAudio();
  }, []);

  const enableNotifications = useCallback(async () => {
    unlockPomodoroAudio();
    const nextState = await requestNotifications();
    setNotifications(nextState);
    if (nextState === 'granted') {
      toast.success('Đã bật thông báo Windows cho Pomodoro.');
    } else if (nextState === 'denied') {
      toast.error('Trình duyệt đang chặn thông báo. Hãy cho phép trong cài đặt trang.');
    }
  }, [toast]);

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
      const message = 'Trình duyệt không cho mở cửa sổ nổi. Hãy thử lại.';
      setPipError(message);
      toast.error(message);
    }
  }, [pip, toast]);

  const refresh = useCallback(() => {
    void updateTimer();
  }, [updateTimer]);

  const nextLabel = timer?.nextType === 'FOCUS' ? 'Bắt đầu tập trung'
    : timer?.nextType === 'SHORT_BREAK' ? 'Bắt đầu nghỉ ngắn' : 'Bắt đầu nghỉ dài';

  const isFinalCountdown = active?.status === 'RUNNING' && remaining > 0 && remaining <= countdownWarningMs;

  const pipContent = pip.container && createPortal(
    <main
      aria-label="Pomodoro"
      className="pip-clock relative isolate grid h-dvh w-screen grid-rows-[auto_1fr_auto] justify-items-center overflow-hidden px-3 pb-4 pt-3 text-[#effaff]"
    >
      <div
        className="pip-city"
        aria-hidden="true"
        style={{ '--pip-wallpaper': `url("${new URL('/images/jkp-wallpaper-indigo.jpg', window.location.origin)}")` } as CSSProperties}
      >
        <CityParticles />
      </div>

      <div
        id="clockMode"
        className="relative z-10 text-[clamp(11px,3.6vw,15px)] font-bold uppercase tracking-[0.16em] text-[#8eeeff] [text-shadow:0_2px_12px_#00122f]"
      >
        {pipModeLabel}
      </div>

      <div className="relative z-10 self-center text-center [text-shadow:0_2px_14px_#00122f]">
        <div
          id="clock"
          role="timer"
          className={`font-mono text-[clamp(44px,min(22vw,32vh),116px)] font-bold leading-none tabular-nums tracking-[-0.015em] ${
            isFinalCountdown ? 'text-[#f0b860]' : 'text-white'
          }`}
        >
          {displayTime}
        </div>
        {pipBlockLabel && (
          <div
            id="clockStatus"
            role="status"
            className="mt-1.5 flex items-center justify-center gap-2 text-[clamp(12px,5.2vh,15px)] font-semibold text-[#dcf5ff]"
          >
            <span className="size-1.5 rounded-full bg-[#7deaff] shadow-[0_0_9px_#53d6ff]" aria-hidden="true" />
            <span>{pipBlockLabel}</span>
          </div>
        )}
      </div>

      {canWrite ? (
        <div className="relative z-10 flex items-center gap-2">
          {active ? (
            <>
              {active.status === 'RUNNING' ? (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => sendCommand('pause')}
                  className="inline-flex h-9 min-w-28 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#c3f7ff]/50 bg-gradient-to-r from-[#96f2ff] to-[#49c4ff] px-4 text-xs font-bold text-[#092344] shadow-[0_4px_19px_#23bfff42] transition hover:brightness-110 disabled:opacity-55"
                >
                  <Pause size={14} aria-hidden="true" /> Tạm dừng
                </button>
              ) : (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => sendCommand('resume')}
                  className="inline-flex h-9 min-w-28 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#c3f7ff]/50 bg-gradient-to-r from-[#96f2ff] to-[#49c4ff] px-4 text-xs font-bold text-[#092344] shadow-[0_4px_19px_#23bfff42] transition hover:brightness-110 disabled:opacity-55"
                >
                  <Play size={14} aria-hidden="true" /> Tiếp tục
                </button>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={() => sendCommand('stop')}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#b1dbff]/25 bg-[#0c1c36]/65 px-3.5 text-xs font-semibold text-[#effaff] backdrop-blur transition hover:bg-[#75ccff]/20 disabled:opacity-55"
              >
                <RotateCcw size={13} aria-hidden="true" /> Dừng sớm
              </button>
            </>
          ) : (
            timer?.nextType && (
              <button
                type="button"
                disabled={disabled}
                onClick={startNext}
                className="inline-flex h-9 min-w-36 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#c3f7ff]/50 bg-gradient-to-r from-[#96f2ff] to-[#49c4ff] px-4 text-xs font-bold text-[#092344] shadow-[0_4px_19px_#23bfff42] transition hover:brightness-110 disabled:opacity-55"
              >
                <Play size={14} aria-hidden="true" /> {nextLabel}
              </button>
            )
          )}
        </div>
      ) : (
        <div />
      )}

      <div className="absolute inset-x-0 bottom-0 z-10 h-[3px] bg-[#bce8ff]/20">
        <div
          className="h-full bg-gradient-to-r from-[#43bfff] to-[#99f7ff] shadow-[0_0_9px_#37cfff] transition-[width] duration-300"
          style={{ width: `${pipRatio * 100}%` }}
        />
      </div>
    </main>,
    pip.container,
  );

  // In-app floating mini-clock when browsing other JKP pages without OS PiP open.
  const showInAppFloat = pathname !== '/pomodoro' && pathname !== '/dashboard' && active?.status === 'RUNNING' && !pip.isOpen;

  const value: PomodoroContextValue = {
    accountId, canWrite, timer, active, remaining, displayTime, busy, syncError, commandError, historyRevision,
    autoContinue, toggleAutoContinue, autoPip, toggleAutoPip, countdownSound, toggleCountdownSound,
    notifications, enableNotifications,
    pip: { mode: pip.mode, isOpen: pip.isOpen, error: pipError, toggle: togglePip },
    blocks, selectedBlockIds, setSelectedBlockIds, toggleSelectedBlock, updateSessionBlocks,
    refreshBlocks: loadBlocks, sendCommand, start, startNext, refresh,
  };

  return (
    <PomodoroContext.Provider value={value}>
      {children}
      {pipContent}
      {showInAppFloat && active && (
        <aside aria-label="Đồng hồ Pomodoro thu nhỏ"
          className={`fixed right-4 bottom-4 z-40 flex items-center gap-3 rounded-xl border bg-[#303852]/95 px-3.5 py-2.5 text-[#f1f5fb] shadow-[0_16px_40px_rgba(9,13,26,0.7)] backdrop-blur ${isFinalCountdown ? 'border-[#f0b860] ring-2 ring-[#f0b860]/30' : 'border-[#64c5eb]/45'}`}>
          <Link href="/pomodoro" className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64c5eb]">{pipModeLabel}</p>
            <p role="timer" className={`font-mono text-xl font-bold tabular-nums leading-tight ${isFinalCountdown ? 'text-[#f0b860]' : 'text-white'}`}>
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
