'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, ApiError, apiMessage } from '@/lib/api';

export function LogoutButton() {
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
    <div className="flex flex-wrap items-center gap-2">
      {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
      <Button type="button" variant="outline" onClick={logout} disabled={busy}>
        <LogOut size={16} aria-hidden="true" /> {busy ? 'Đang đăng xuất…' : 'Đăng xuất'}
      </Button>
    </div>
  );
}
