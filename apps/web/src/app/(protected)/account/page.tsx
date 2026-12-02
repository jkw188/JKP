import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAccount, requireSession } from '@/lib/session';
import { AccountForm } from './account-form';

export const metadata: Metadata = { title: 'Tài khoản' };

export default async function AccountPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.AccountRead)) redirect('/access-denied');
  const account = await getAccount();
  if (!account) redirect('/access-denied');

  return (
    <section>
      <h1 className="text-3xl font-bold tracking-tight">Tài khoản</h1>
      <div className="mt-6 max-w-lg rounded-xl border border-slate-200 bg-white p-6">
        <AccountForm account={account} canWrite={user.permissions.includes(Permission.AccountWrite)} />
      </div>
    </section>
  );
}
