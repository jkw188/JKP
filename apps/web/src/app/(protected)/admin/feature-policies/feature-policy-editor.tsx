'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  featurePolicyUpdateSchema, featureStateSchema, type FeaturePolicy, type FeaturePolicyUpdate, type FeatureState,
} from '@jkp/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { savePlan } from '@/lib/action-management';
import { api, ApiError, apiMessage } from '@/lib/api';

const stateLabels: Record<FeatureState, string> = {
  ENABLED: 'Bật',
  LOCKED: 'Khóa (chỉ đọc)',
  DISABLED: 'Tắt',
};

const stateEffects: Record<FeatureState, string> = {
  ENABLED: 'Người có quyền có thể đọc và ghi Action Log.',
  LOCKED: 'Người có quyền vẫn đọc được Action Log. Hệ thống dừng tạo, sửa và xóa.',
  DISABLED: 'Hệ thống dừng đọc và ghi Action Log, đồng thời ẩn số liệu Action Log trên báo cáo.',
};

export function FeaturePolicyEditor({ initialPolicy, canWrite }: { initialPolicy: FeaturePolicy; canWrite: boolean }) {
  const router = useRouter();
  const [savedPolicy, setSavedPolicy] = useState<FeaturePolicy>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const [reloading, setReloading] = useState(false);
  const policy = savedPolicy ?? initialPolicy;
  const { register, control, handleSubmit, reset, formState: { isSubmitting } } = useForm<FeaturePolicyUpdate>({
    resolver: zodResolver(featurePolicyUpdateSchema),
    defaultValues: { state: policy.state, revision: policy.revision },
  });
  const nextState = useWatch({ control, name: 'state' });

  function applyPolicy(current: FeaturePolicy) {
    setSavedPolicy(current);
    reset({ state: current.state, revision: current.revision });
    setNeedsReload(false);
  }

  async function reloadPolicy() {
    setReloading(true);
    setError('');
    setNotice('');
    try {
      const { items } = await api<{ items: FeaturePolicy[] }>('/admin/feature-policies');
      const current = items.find(item => item.featureCode === policy.featureCode);
      if (!current) throw new Error('Missing feature policy');
      applyPolicy(current);
      setNotice('Đã tải cấu hình hiện tại. Hãy chọn lại trạng thái muốn áp dụng.');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return router.replace('/login');
      if (error instanceof ApiError && error.status === 403) return router.replace('/access-denied');
      setError(apiMessage(error));
    } finally {
      setReloading(false);
    }
  }

  const submit = handleSubmit(async input => {
    if (!canWrite || needsReload || input.state === policy.state) return;
    const confirmed = window.confirm(`Chuyển Action Log sang “${stateLabels[input.state]}” trên toàn hệ thống?\n\n${stateEffects[input.state]}`);
    if (!confirmed) return;
    setNotice('');
    setError('');
    try {
      const current = await savePlan<FeaturePolicy>(`/admin/feature-policies/${policy.featureCode}`, 'PUT', input);
      applyPolicy(current);
      setNotice(`Đã lưu cấu hình ở phiên bản ${current.revision}.`);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) return router.replace('/login');
        if (error.status === 403) return router.replace('/access-denied');
        if ([400, 404, 409].includes(error.status)) setNeedsReload(true);
      }
      setError(apiMessage(error));
    }
  });

  return (
    <section aria-labelledby={policy.featureCode} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <div>
        <h2 id={policy.featureCode} className="text-xl font-semibold">Action Log</h2>
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <div><dt className="text-slate-600">Trạng thái hiện tại</dt><dd className="font-semibold">{stateLabels[policy.state]}</dd></div>
          <div><dt className="text-slate-600">Phiên bản</dt><dd className="font-semibold">{policy.revision}</dd></div>
        </dl>
      </div>
      {canWrite && (
        <form onSubmit={submit} className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-full max-w-xs space-y-1.5 text-sm font-semibold">
              <span className="block">Trạng thái mới</span>
              <select {...register('state')} defaultValue={policy.state} className="form-input"
                disabled={isSubmitting || reloading || needsReload}>
                {featureStateSchema.options.map(state => <option key={state} value={state}>{stateLabels[state]}</option>)}
              </select>
            </label>
            <Button type="submit" disabled={isSubmitting || reloading || needsReload || nextState === policy.state}>
              {isSubmitting ? 'Đang lưu…' : 'Lưu trạng thái'}
            </Button>
            {needsReload && <Button type="button" variant="outline" disabled={reloading} onClick={reloadPolicy}>
              {reloading ? 'Đang tải…' : 'Tải cấu hình hiện tại'}
            </Button>}
          </div>
          {notice && <p role="status" className="text-sm text-teal-800">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        </form>
      )}
    </section>
  );
}
