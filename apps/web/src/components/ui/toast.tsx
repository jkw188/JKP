'use client';

import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  variant: ToastVariant;
  message: string;
}

interface ToastContextValue {
  notify: (message: string, variant?: ToastVariant) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const variantStyle: Record<ToastVariant, { container: string; icon: string }> = {
  success: {
    container: 'border-teal-200 bg-white text-slate-900 shadow-lg ring-1 ring-teal-500/15',
    icon: 'text-teal-700',
  },
  error: {
    container: 'border-red-200 bg-white text-slate-900 shadow-lg ring-1 ring-red-500/20',
    icon: 'text-red-600',
  },
  info: {
    container: 'border-slate-200 bg-white text-slate-900 shadow-lg ring-1 ring-slate-900/10',
    icon: 'text-slate-600',
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts(current => current.filter(item => item.id !== id));
  }, []);

  const notify = useCallback((message: string, variant: ToastVariant = 'info') => {
    const text = message.trim();
    if (!text) return;
    const id = nextIdRef.current++;
    setToasts(current => [...current.slice(-4), { id, variant, message: text }]);
    const duration = variant === 'error' ? 6000 : 4000;
    const timer = window.setTimeout(() => {
      timersRef.current.delete(id);
      setToasts(current => current.filter(item => item.id !== id));
    }, duration);
    timersRef.current.set(id, timer);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(() => ({
    notify,
    success: (message: string) => notify(message, 'success'),
    error: (message: string) => notify(message, 'error'),
    info: (message: string) => notify(message, 'info'),
    dismiss,
  }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-label="Thông báo hệ thống"
        className="pointer-events-none fixed right-4 top-4 z-[120] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        {toasts.map(item => {
          const style = variantStyle[item.variant];
          const Icon = item.variant === 'success' ? CheckCircle2 : item.variant === 'error' ? AlertCircle : Info;
          return (
            <div
              key={item.id}
              role={item.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${style.container}`}
            >
              <Icon size={18} aria-hidden="true" className={`mt-0.5 shrink-0 ${style.icon}`} />
              <p className="min-w-0 flex-1 wrap-anywhere leading-snug">{item.message}</p>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismiss(item.id)}
                className="grid size-6 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast phải được dùng bên trong ToastProvider.');
  }
  return ctx;
}
