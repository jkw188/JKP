import { Permission } from '@jkp/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/session';
import { PlanTracking } from './plan-tracking';

export const metadata: Metadata = { title: 'Plan Tracking' };

export default async function PlanTrackingPage() {
  const user = await requireSession();
  if (!user.permissions.includes(Permission.ActionPlanRead)) redirect('/access-denied');

  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight">Plan Tracking</h1>
      <PlanTracking canWrite={user.permissions.includes(Permission.ActionPlanWrite)} />
    </>
  );
}
