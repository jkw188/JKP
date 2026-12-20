'use client';

import { Check, PictureInPicture2, Tags } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { WorkspaceTabs } from '@/components/ui/workspace-tabs';
import { PomodoroHistory } from './pomodoro-history';
import { formatPomodoroBlocks, pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';
import { formatRemaining, usePomodoro } from './pomodoro-provider';
import { PomodoroTracking } from './pomodoro-tracking';

export function Pomodoro() {
  const {
    canWrite, timer, active, remaining, busy, syncError, historyRevision,
    autoContinue, toggleAutoContinue, autoPip, toggleAutoPip, countdownSound, toggleCountdownSound,
    notifications, enableNotifications, pip, blocks, selectedBlockIds, setSelectedBlockIds,
    toggleSelectedBlock, updateSessionBlocks, sendCommand, start, refresh,
  } = usePomodoro();

  const phase = active?.type ?? timer?.nextType;
  const disabled = busy || Boolean(syncError) || (active?.status === 'RUNNING' && remaining <= 0);
  const isFinalCountdown = active?.status === 'RUNNING' && remaining > 0 && remaining <= 3_000;
  const statusText = active
    ? active.status === 'PAUSED' ? 'Đang tạm dừng' : remaining > 0 ? 'Đang chạy' : 'Đang đồng bộ kết quả…'
    : 'Sẵn sàng bắt đầu';

  const activeBlockIds = active?.type === 'FOCUS' ? active.blocks.map(block => block.id) : [];

  function handleToggleActiveBlock(blockId: string) {
    if (!active || active.type !== 'FOCUS' || disabled) return;
    const next = activeBlockIds.includes(blockId)
      ? activeBlockIds.filter(id => id !== blockId)
      : [...activeBlockIds, blockId];
    updateSessionBlocks(active.id, next);
  }

  return (
    <div className="workspace-page">
      <WorkspaceTabs
        label="Mục Pomodoro"
        tabs={[
          {
            id: 'timer',
            label: 'Đồng hồ',
            content: (
              <section aria-label="Đồng hồ Pomodoro" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
                {!timer && !syncError && <p role="status" className="text-sm text-slate-600">Đang tải đồng hồ…</p>}
                {timer && phase && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-semibold">{pomodoroTypeLabels[phase]}</h2>
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-sm text-slate-600">{timer.focusInCycle}/4 phiên tập trung trong chu kỳ</p>
                        {pip.mode && (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-9 px-3"
                            aria-pressed={pip.isOpen}
                            title={pip.mode === 'document' ? 'Mở đồng hồ trong cửa sổ nổi luôn hiển thị trên cùng' : 'Mở đồng hồ dạng video nổi'}
                            onClick={() => void pip.toggle()}
                          >
                            <PictureInPicture2 aria-hidden className="size-4" />
                            {pip.isOpen ? 'Đóng cửa sổ nổi' : 'Cửa sổ nổi'}
                          </Button>
                        )}
                      </div>
                    </div>

                    {active ? (
                      <>
                        <p
                          role="timer"
                          aria-label="Thời gian còn lại"
                          className={`text-5xl font-semibold tabular-nums tracking-tight sm:text-6xl ${isFinalCountdown ? 'text-amber-600' : 'text-teal-900'}`}
                        >
                          {formatRemaining(remaining)}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                          <span role="status">{statusText}</span>
                          {active.type === 'FOCUS' && (
                            <>
                              <span aria-hidden="true">·</span>
                              {active.blocks.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {active.blocks.map(block => (
                                    <span
                                      key={block.id}
                                      title={block.name}
                                      className="inline-flex items-center rounded border border-teal-200 bg-teal-50 px-2 py-0.5 font-mono text-xs font-semibold text-teal-900"
                                    >
                                      {block.code}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span>{formatPomodoroBlocks(active.blocks)}</span>
                              )}
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <p role="status" className="text-sm text-slate-600">{statusText}</p>
                    )}

                    {pip.isOpen && (
                      <p className="text-sm text-teal-800">
                        Đồng hồ đang hiển thị trong cửa sổ nổi (vẫn giữ mở khi chuyển trang trong JKP).
                      </p>
                    )}
                  </>
                )}

                {canWrite && active && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap gap-2">
                      {active.status === 'RUNNING'
                        ? <Button type="button" disabled={disabled} onClick={() => sendCommand('pause')}>Tạm dừng</Button>
                        : <Button type="button" disabled={disabled} onClick={() => sendCommand('resume')}>Tiếp tục</Button>}
                      <Button type="button" variant="outline" disabled={disabled} onClick={() => sendCommand('stop')}>Dừng sớm</Button>
                    </div>

                    {active.type === 'FOCUS' && blocks.length > 0 && (
                      <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <Tags size={13} aria-hidden="true" className="text-teal-700" />
                            Block cho phiên hiện tại (chọn 0, 1 hoặc nhiều Block)
                          </span>
                          {activeBlockIds.length > 0 && (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => updateSessionBlocks(active.id, [])}
                              className="cursor-pointer text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline disabled:opacity-50"
                            >
                              Bỏ chọn hết
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {blocks.map(block => {
                            const selected = activeBlockIds.includes(block.id);
                            return (
                              <button
                                key={block.id}
                                type="button"
                                disabled={disabled}
                                aria-pressed={selected}
                                title={block.name}
                                onClick={() => handleToggleActiveBlock(block.id)}
                                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  selected
                                    ? 'border-teal-600 bg-teal-700 text-white'
                                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50'
                                }`}
                              >
                                {selected && <Check size={12} aria-hidden="true" />}
                                <span className="font-mono">{block.code}</span>
                                <span className={`font-normal ${selected ? 'text-teal-100' : 'text-slate-500'}`}>
                                  {block.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {canWrite && timer?.nextType === 'FOCUS' && (
                  <form
                    className="space-y-3"
                    onSubmit={event => {
                      event.preventDefault();
                      start({
                        type: 'FOCUS',
                        ...(selectedBlockIds.length > 0 && { blockIds: selectedBlockIds }),
                      });
                    }}
                  >
                    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                          <Tags size={15} aria-hidden="true" className="text-teal-700" />
                          Block tập trung
                          <span className="text-xs font-normal text-slate-500">
                            ({selectedBlockIds.length === 0 ? ungroupedLabel : `Đã chọn ${selectedBlockIds.length} Block`})
                          </span>
                        </span>
                        <div className="flex items-center gap-3 text-xs">
                          {selectedBlockIds.length > 0 && (
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => setSelectedBlockIds([])}
                              className="cursor-pointer font-medium text-slate-600 hover:text-slate-900 hover:underline disabled:opacity-50"
                            >
                              Bỏ chọn hết
                            </button>
                          )}
                          <Link href="/block-catalog" className="font-semibold text-teal-800 hover:underline">
                            Quản lý Danh mục khối
                          </Link>
                        </div>
                      </div>

                      {blocks.length === 0 ? (
                        <p className="text-xs text-slate-600">
                          Chưa có Block nào trong Danh mục khối. Bạn vẫn có thể bắt đầu phiên tập trung không gắn Block.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn Block cho phiên tập trung">
                          {blocks.map(block => {
                            const selected = selectedBlockIds.includes(block.id);
                            return (
                              <button
                                key={block.id}
                                type="button"
                                disabled={disabled}
                                aria-pressed={selected}
                                title={block.name}
                                onClick={() => toggleSelectedBlock(block.id)}
                                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                                  selected
                                    ? 'border-teal-600 bg-teal-700 text-white shadow-xs'
                                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50'
                                }`}
                              >
                                {selected && <Check size={13} aria-hidden="true" />}
                                <span className="font-mono">{block.code}</span>
                                <span className={`font-normal ${selected ? 'text-teal-100' : 'text-slate-500'}`}>
                                  {block.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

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
                      <input
                        type="checkbox"
                        className="size-4 accent-teal-700"
                        checked={autoContinue}
                        onChange={event => toggleAutoContinue(event.currentTarget.checked)}
                      />
                      Tự động chuyển giữa tập trung và nghỉ
                    </label>
                    {pip.mode && (
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-4 accent-teal-700"
                          checked={autoPip}
                          onChange={event => toggleAutoPip(event.currentTarget.checked)}
                        />
                        Tự bật cửa sổ nổi khi chuyển trang
                      </label>
                    )}
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-4 accent-teal-700"
                        checked={countdownSound}
                        onChange={event => toggleCountdownSound(event.currentTarget.checked)}
                      />
                      Âm thanh đếm ngược 3 giây
                    </label>
                    {notifications === 'default' && (
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-9 px-3"
                        onClick={() => void enableNotifications()}
                      >
                        Bật thông báo màn hình
                      </Button>
                    )}
                    {notifications === 'granted' && <span className="text-slate-600">Thông báo màn hình đang bật</span>}
                    {notifications === 'denied' && (
                      <span className="text-amber-700">Thông báo đang bị chặn — hãy cho phép trong cài đặt trang của trình duyệt.</span>
                    )}
                  </div>
                )}

                {syncError && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p role="alert" className="text-sm text-red-700">{syncError}</p>
                    <Button type="button" variant="outline" disabled={busy} onClick={refresh}>Tải lại đồng hồ</Button>
                  </div>
                )}
              </section>
            ),
          },
          {
            id: 'tracking',
            label: 'Tracking',
            content: <PomodoroTracking revision={historyRevision} />,
          },
          {
            id: 'history',
            label: 'Lịch sử phiên',
            content: <PomodoroHistory revision={historyRevision} />,
          },
        ]}
      />
    </div>
  );
}
