import { useEffect, useState } from 'react';
import { useToast } from '@/components/ui/toast';
import { api, apiMessage } from '@/lib/api';

type Change = 'task' | 'action';

export function useDashboardRevision(kind: Change) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision(previous => previous + 1);
    window.addEventListener(`dashboard:${kind}`, refresh);
    return () => window.removeEventListener(`dashboard:${kind}`, refresh);
  }, [kind]);
  return revision;
}

export function CompletionCheckbox({ label, disabled, target }: {
  label: string;
  disabled: boolean;
  target: { kind: 'task'; id: string } | { kind: 'action'; periodId: string; id: string };
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);

  async function complete() {
    setSaving(true);
    try {
      if (target.kind === 'task') {
        await api(`/task-assignments/${target.id}/completion`, { method: 'PUT' });
      } else {
        await api(`/plan-tracking/${target.periodId}/items/${target.id}/status`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'FINISHED' }),
        });
      }
      window.dispatchEvent(new Event(`dashboard:${target.kind}`));
    } catch (error) {
      setSaving(false);
      toast.error(apiMessage(error));
    }
  }

  return (
    <input type="checkbox" aria-label={`Hoàn thành ${label}`} checked={saving}
      disabled={disabled || saving} onChange={complete} />
  );
}
