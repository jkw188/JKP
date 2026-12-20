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
    <section className="card personal-panel flex-1">
      <h1 className="section-head"><span className="section-title-accent">Tài khoản</span></h1>
      <div className="max-w-[500px]">
        <AccountForm account={account} canWrite={user.permissions.includes(Permission.AccountWrite)} />
      </div>
    </section>
  );
}
