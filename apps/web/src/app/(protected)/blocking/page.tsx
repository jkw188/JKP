import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { BlockingSettings } from './blocking-settings';

export const metadata: Metadata = { title: 'Thiết lập Blocking' };

export default async function BlockingPage() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.BlockingRead)) redirect('/access-denied');

  return <BlockingSettings canWrite={permissions.includes(Permission.BlockingWrite)} />;
}
