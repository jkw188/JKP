import { defaultPreferences } from '@jkp/contracts';
import type { Metadata } from 'next';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { PreferencesForm } from './preferences-form';

export const metadata: Metadata = { title: 'Cài đặt cá nhân' };

export default async function PreferencesPage() {
  const { userId } = await requireSession();
  const preferences = await getEffectivePreferences();
  const timeZones = [...new Set([
    'UTC', defaultPreferences.timeZone, preferences.timeZone, ...Intl.supportedValuesOf('timeZone'),
  ])].sort();

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight">Cài đặt cá nhân</h1>
      <PreferencesForm key={userId} preferences={preferences} timeZones={timeZones} />
    </section>
  );
}
