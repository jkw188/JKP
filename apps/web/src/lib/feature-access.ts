import 'server-only';
import type { EffectiveFeature } from '@jkp/contracts';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { ApiError } from './api';
import { authenticatedGet } from './session';

export const getActionLogAccess = cache(async () => {
  try {
    const { items } = await authenticatedGet<{ items: EffectiveFeature[] }>('/features');
    const access = items.find(feature => feature.featureCode === 'ACTION_LOG');
    if (!access) throw new Error('ACTION_LOG is missing from the feature registry');
    return access;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    throw error;
  }
});
