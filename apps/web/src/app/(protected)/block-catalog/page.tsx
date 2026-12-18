import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { BlockCatalog } from './block-catalog';

export const metadata: Metadata = { title: 'Danh mục khối' };

export default async function BlockCatalogPage() {
  const { permissions } = await requireSession();
  if (!permissions.includes(Permission.BlockingRead)) redirect('/access-denied');
  return <BlockCatalog canWrite={permissions.includes(Permission.BlockingWrite)} />;
}
