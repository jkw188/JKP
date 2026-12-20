import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { Account, EffectivePreferences, SessionUser } from '@jkp/contracts';
import { ApiError, readApiResponse } from './api';

const apiUrl = (process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:24000').replace(/\/$/, '');

export async function authenticatedGet<T>(path: string): Promise<T> {
  const token = (await cookies()).get('jkp_session')?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new ApiError(401, 'Phiên đăng nhập không hợp lệ.');
  }
  const response = await fetch(`${apiUrl}${path}`, {
    cache: 'no-store',
    headers: { Cookie: `jkp_session=${token}` },
  });
  return readApiResponse<T>(response);
}

async function getAccountData<T>(path: string): Promise<T | null> {
  try {
    return await authenticatedGet<T>(path);
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  }
}

export const getSession = cache(() => getAccountData<SessionUser>('/auth/session'));
export const getAccount = () => getAccountData<Account>('/account');

export const getEffectivePreferences = cache(async () => {
  try {
    return await authenticatedGet<EffectivePreferences>('/me/preferences');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    if (error instanceof ApiError && error.status === 403) redirect('/access-denied');
    throw error;
  }
});

export async function requireSession() {
  const user = await getSession();
  if (!user) redirect('/login');
  return user;
}
