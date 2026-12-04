import { calendarDateFormatter, Permission } from '@jkp/contracts';
import { redirect } from 'next/navigation';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { FinanceOverviewScreen } from './finance-overview-screen';

export default async function FinanceOverviewPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.FinanceRead)) redirect('/access-denied');
  const { timeZone } = await getEffectivePreferences();
  return <FinanceOverviewScreen
    today={calendarDateFormatter(timeZone)(new Date())}
    canWrite={user.permissions.includes(Permission.FinanceWrite)}
  />;
}
