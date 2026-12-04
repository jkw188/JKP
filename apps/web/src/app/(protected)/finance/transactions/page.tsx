import { calendarDateFormatter, Permission } from '@jkp/contracts';
import { redirect } from 'next/navigation';
import { getEffectivePreferences, requireSession } from '@/lib/session';
import { TransactionJournal } from './transaction-journal';

export default async function TransactionsPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.FinanceRead)) redirect('/access-denied');
  const { timeZone } = await getEffectivePreferences();
  const today = calendarDateFormatter(timeZone)(new Date());
  return <TransactionJournal today={today} timeZone={timeZone} canWrite={user.permissions.includes(Permission.FinanceWrite)} />;
}
