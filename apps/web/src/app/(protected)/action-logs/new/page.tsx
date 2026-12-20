import { redirect } from 'next/navigation';

export default async function NewActionLogPage({ searchParams }: {
  searchParams: Promise<{ actionId?: string }>;
}) {
  const { actionId } = await searchParams;
  redirect(actionId ? `/action-logs?actionId=${encodeURIComponent(actionId)}` : '/action-logs');
}
