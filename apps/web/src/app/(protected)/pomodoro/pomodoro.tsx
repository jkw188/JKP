'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { pomodoroCategorySchema } from '@jkp/contracts';
import { PictureInPicture2 } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { PomodoroHistory } from './pomodoro-history';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';
import { formatRemaining, usePomodoro } from './pomodoro-provider';

const focusFormSchema = z.object({ category: pomodoroCategorySchema.or(z.literal('')) });

export function Pomodoro() {
  const {
    canWrite, timer, active, remaining, busy, syncError, commandError, historyRevision,
    autoContinue, toggleAutoContinue, autoPip, toggleAutoPip, notifications, enableNotifications,
    pip, selectedCategory, setSelectedCategory, sendCommand, start, refresh,
  } = usePomodoro();

  const form = useForm<z.infer<typeof focusFormSchema>>({
    resolver: zodResolver(focusFormSchema),
    defaultValues: { category: selectedCategory },
  });

  const watchedCategory = form.watch('category');
  useEffect(() => {
    setSelectedCategory(watchedCategory);
  }, [watchedCategory, setSelectedCategory]);

  const phase = active?.type ?? timer?.nextType;
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);
  const statusText = active
    ? active.status === 'PAUSED' ? 'Đang tạm dừng' : remaining > 0 ? 'Đang chạy' : 'Đang đồng bộ kết quả…'
    : 'Sẵn sàng bắt đầu';

  return (
    <div className="workspace-page">
      <WorkspaceTabs label="Mục Pomodoro" tabs={[{ id: 'timer', label: 'Đồng hồ', content: (
        <section aria-label="Đồng hồ Pomodoro" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          {!timer && !syncError && <p role="status" className="text-sm text-slate-600">Đang tải đồng hồ…</p>}
          {timer && phase && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{pomodoroTypeLabels[phase]}</h2>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-slate-600">{timer.focusInCycle}/4 phiên tập trung trong chu kỳ</p>
                  {pip.mode && (
                    <Button type="button" variant="outline" className="min-h-9 px-3" aria-pressed={pip.isOpen}
                      title={pip.mode === 'document' ? 'Mở đồng hồ trong cửa sổ nổi luôn hiển thị trên cùng' : 'Mở đồng hồ dạng video nổi'}
                      onClick={() => void pip.toggle()}>
                      <PictureInPicture2 aria-hidden className="size-4" />
                      {pip.isOpen ? 'Đóng cửa sổ nổi' : 'Cửa sổ nổi'}
                    </Button>
                  )}
                </div>
              </div>
              {active ? (
                <>
                  <p role="timer" aria-label="Thời gian còn lại" className="text-5xl font-semibold tabular-nums tracking-tight text-teal-900 sm:text-6xl">
                    {formatRemaining(remaining)}
                  </p>
                  <p role="status" className="text-sm text-slate-600">
                    {statusText}
                    {active.type === 'FOCUS' && ` · ${active.category ?? ungroupedLabel}`}
                  </p>
                </>
              ) : <p role="status" className="text-sm text-slate-600">{statusText}</p>}
              {pip.isOpen && <p className="text-sm text-teal-800">Đồng hồ đang hiển thị trong cửa sổ nổi (vẫn giữ mở khi chuyển trang trong JKP).</p>}
            </>
          )}
          {canWrite && active && (
            <div className="flex flex-wrap gap-2">
              {active.status === 'RUNNING'
                ? <Button type="button" disabled={disabled} onClick={() => sendCommand('pause')}>Tạm dừng</Button>
                : <Button type="button" disabled={disabled} onClick={() => sendCommand('resume')}>Tiếp tục</Button>}
              <Button type="button" variant="outline" disabled={disabled} onClick={() => sendCommand('stop')}>Dừng sớm</Button>
            </div>
          )}
          {canWrite && timer?.nextType === 'FOCUS' && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={form.handleSubmit(({ category }) => {
              start({ type: 'FOCUS', ...(category && { category }) });
            })}>
              <label className="text-sm font-medium">
                Nhóm tập trung
                <select {...form.register('category')} disabled={disabled}
                  className="mt-1 block min-h-11 rounded-lg border border-slate-300 bg-white px-3">
                  <option value="">{ungroupedLabel}</option>
                  {pomodoroCategorySchema.options.map(category => <option key={category} value={category}>{category}</option>)}
                </select>
              </label>
              <Button type="submit" disabled={disabled}>Bắt đầu tập trung</Button>
            </form>
          )}
          {canWrite && (timer?.nextType === 'SHORT_BREAK' || timer?.nextType === 'LONG_BREAK') && (
            <Button type="button" disabled={disabled} onClick={() => start({ type: timer.nextType })}>
              {timer.nextType === 'SHORT_BREAK' ? 'Bắt đầu nghỉ ngắn' : 'Bắt đầu nghỉ dài'}
            </Button>
          )}
          {canWrite && timer && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="size-4 accent-teal-700" checked={autoContinue}
                  onChange={event => toggleAutoContinue(event.currentTarget.checked)} />
                Tự động chuyển giữa tập trung và nghỉ
              </label>
              {pip.mode && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-teal-700" checked={autoPip}
                    onChange={event => toggleAutoPip(event.currentTarget.checked)} />
                  Tự bật cửa sổ nổi khi chuyển trang
                </label>
              )}
              {notifications === 'default' && (
                <Button type="button" variant="outline" className="min-h-9 px-3"
                  onClick={() => void enableNotifications()}>Bật thông báo màn hình</Button>
              )}
              {notifications === 'granted' && <span className="text-slate-600">Thông báo màn hình đang bật</span>}
              {notifications === 'denied' && (
                <span className="text-amber-700">Thông báo đang bị chặn — hãy cho phép trong cài đặt trang của trình duyệt.</span>
              )}
            </div>
          )}
          {pip.error && <p role="alert" className="text-sm text-red-700">{pip.error}</p>}
          {commandError && <p role="alert" className="text-sm text-red-700">{commandError}</p>}
          {syncError && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className="text-sm text-red-700">{syncError}</p>
              <Button type="button" variant="outline" disabled={busy} onClick={refresh}>Tải lại đồng hồ</Button>
            </div>
          )}
        </section>
      ) }, { id: 'history', label: 'Lịch sử phiên', content: <PomodoroHistory revision={historyRevision} /> }]} />
    </div>
  );
}
