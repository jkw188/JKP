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
    <section className="card personal-panel flex-1">
      <h1 className="section-head"><span className="section-title-accent">Cài đặt cá nhân</span></h1>
      <PreferencesForm key={userId} preferences={preferences} timeZones={timeZones} />
    </section>
  );
}
