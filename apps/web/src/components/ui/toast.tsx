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
    container: 'border-[#2ecc8f]/40 bg-[#303852] text-[#f1f5fb] shadow-[0_14px_34px_rgba(9,13,26,0.65)]',
    icon: 'text-[#2ecc8f]',
  },
  error: {
    container: 'border-[#e76f78]/45 bg-[#303852] text-[#f1f5fb] shadow-[0_14px_34px_rgba(9,13,26,0.65)]',
    icon: 'text-[#e76f78]',
  },
  info: {
    container: 'border-[#64c5eb]/40 bg-[#303852] text-[#f1f5fb] shadow-[0_14px_34px_rgba(9,13,26,0.65)]',
    icon: 'text-[#64c5eb]',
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
              className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm backdrop-blur ${style.container}`}
            >
              <Icon size={18} aria-hidden="true" className={`mt-0.5 shrink-0 ${style.icon}`} />
              <p className="min-w-0 flex-1 wrap-anywhere leading-snug">{item.message}</p>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismiss(item.id)}
                className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-[#99a8c6] hover:bg-white/10 hover:text-white"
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
