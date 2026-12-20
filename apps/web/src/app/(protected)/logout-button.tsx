'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError, apiMessage } from '@/lib/api';

export function LogoutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch (cause) {
      if (!(cause instanceof ApiError) || cause.status !== 401) {
        setError(apiMessage(cause));
        setBusy(false);
        return;
      }
    }
    router.replace('/login');
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1">
      {error && <span role="alert" className="text-xs text-[#e76f78]">{error}</span>}
      <button
        type="button"
        onClick={logout}
        disabled={busy}
        className={
          className ??
          'flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2.5 py-2 text-left text-xs font-semibold text-[#e76f78] transition-colors hover:bg-[#e76f78]/14 disabled:opacity-55'
        }
      >
        <LogOut size={15} aria-hidden="true" />
        {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
      </button>
    </div>
  );
}
