'use client';

import { Check, Pause, PictureInPicture2, Play, RotateCcw, Tags } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useState } from 'react';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { PomodoroHistory } from './pomodoro-history';
import { pomodoroTypeLabels, ungroupedLabel } from './pomodoro-labels';
import { usePomodoro } from './pomodoro-provider';
import { PomodoroTracking } from './pomodoro-tracking';

export function Pomodoro() {
  const [blocksOpen, setBlocksOpen] = useState(false);
  const {
    canWrite, timer, active, remaining, displayTime, busy, syncError, historyRevision,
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
  const focusBlockIds = active ? activeBlockIds : selectedBlockIds;
  const focusBlocks = active?.type === 'FOCUS' ? active.blocks : blocks.filter(block => focusBlockIds.includes(block.id));
  const plannedMs = (active?.durationSeconds ?? 0) * 1000;
  const ratio = active && plannedMs > 0 ? Math.max(0, Math.min(1, remaining / plannedMs)) : 1;
  const ringCircumference = 565;
  const ringOffset = ringCircumference * (1 - ratio);

  function handleToggleActiveBlock(blockId: string) {
    if (!active || active.type !== 'FOCUS' || disabled) return;
    const next = activeBlockIds.includes(blockId)
      ? activeBlockIds.filter(id => id !== blockId)
      : [...activeBlockIds, blockId];
    updateSessionBlocks(active.id, next);
  }

  return (
    <div className="pomo-layout">
      {/* Left Column: Circular Ring Timer Card */}
      <section
        aria-label="Đồng hồ Pomodoro"
        className="card flex min-w-0 flex-col justify-between gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="section-title-accent">
              Đồng hồ{phase ? ` · ${pomodoroTypeLabels[phase]}` : ''}
            </h2>
            {timer && (
              <span className="rounded-[3px] bg-[#64c5eb]/14 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#a6e3f7]">
                {timer.focusInCycle}/4
              </span>
            )}
          </div>
          {pip.mode && (
            <button
              type="button"
              aria-pressed={pip.isOpen}
              title={pip.mode === 'document' ? 'Mở đồng hồ trong cửa sổ nổi luôn hiển thị trên cùng' : 'Mở đồng hồ dạng video nổi'}
              onClick={() => void pip.toggle()}
              className="btn-slate h-7 cursor-pointer px-2.5 text-[11.5px]"
            >
              <PictureInPicture2 size={13} aria-hidden="true" />
              {pip.isOpen ? 'Đóng nổi' : 'Cửa sổ nổi'}
            </button>
          )}
        </div>

        {!timer && !syncError && (
          <p role="status" className="py-8 text-center text-xs text-[#a2b0cc]">Đang tải đồng hồ…</p>
        )}

        {syncError && (
          <div className="flex flex-wrap items-center gap-2 rounded border border-[#e76f78]/35 bg-[#e76f78]/14 p-3">
            <p role="alert" className="text-xs text-[#e76f78]">{syncError}</p>
            <Button type="button" variant="outline" disabled={busy} onClick={refresh}>Tải lại đồng hồ</Button>
          </div>
        )}

        {timer && phase && (
          <div className="flex flex-col items-center gap-3.5 text-center">
            <div className="relative grid size-[176px] place-items-center">
              <svg width="176" height="176" viewBox="0 0 204 204" className="-rotate-90" aria-hidden="true">
                <circle cx="102" cy="102" r="90" fill="none" stroke="#0c1628" strokeWidth="8" />
                <circle
                  cx="102"
                  cy="102"
                  r="90"
                  fill="none"
                  stroke={isFinalCountdown ? '#f0b860' : '#54d7ff'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div
                  role="timer"
                  aria-label="Thời gian còn lại"
                  className={`font-mono text-4xl font-bold tabular-nums leading-none ${
                    isFinalCountdown ? 'text-[#f0b860]' : 'text-white'
                  }`}
                >
                  {displayTime}
                </div>
                <div role="status" className="mt-1.5 text-[11.5px] text-[#99a8c6]">
                  {statusText}
                </div>
              </div>
            </div>

            {pip.isOpen && (
              <p className="text-[11.5px] text-[#a6e3f7]">
                Đang hiển thị trong cửa sổ nổi (giữ mở khi chuyển trang).
              </p>
            )}

            {/* Block Selector / Active Blocks */}
            {phase === 'FOCUS' && (
              <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#94aed7]/13 bg-[#262d46] p-2.5 text-left">
                <span className="pomo-summary">Block tập trung</span>
                <div className="flex min-w-0 items-center gap-1.5">
                  {focusBlocks.length > 0 ? <span className="badge badge-cyan badge-mono truncate" title={focusBlocks.map(block => block.code).join(', ')}>
                    {focusBlocks[0].code}{focusBlocks.length > 1 ? ` +${focusBlocks.length - 1}` : ''}
                  </span> : <span className="pomo-summary">{ungroupedLabel}</span>}
                  {canWrite && <button type="button" disabled={disabled} className="btn-slate h-7 px-2" onClick={() => setBlocksOpen(true)}>
                    <Tags size={12} aria-hidden="true" /> Chọn
                  </button>}
                </div>
              </div>
            )}
            {canWrite && phase === 'FOCUS' && blocksOpen && (
              <WorkspaceDialog title="Block tập trung" onClose={() => setBlocksOpen(false)} size="md">
              <div className="text-left">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#a2b0cc]">
                    <Tags size={12} aria-hidden="true" className="text-[#64c5eb]" />
                    Block tập trung
                    <span className="font-normal text-[#99a8c6]">
                      (
                      {active
                        ? activeBlockIds.length === 0
                          ? ungroupedLabel
                          : `${activeBlockIds.length} Block`
                        : selectedBlockIds.length === 0
                          ? ungroupedLabel
                          : `${selectedBlockIds.length} Block`}
                      )
                    </span>
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
                    {(active ? activeBlockIds.length : selectedBlockIds.length) > 0 && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => (active ? updateSessionBlocks(active.id, []) : setSelectedBlockIds([]))}
                        className="cursor-pointer text-[#99a8c6] hover:text-white hover:underline disabled:opacity-50"
                      >
                        Bỏ chọn
                      </button>
                    )}
                    <Link href="/block-catalog" className="font-semibold text-[#64c5eb] hover:underline">
                      Danh mục
                    </Link>
                  </div>
                </div>
                {blocks.length === 0 ? (
                  <p className="text-[11px] text-[#99a8c6]">Chưa có Block nào. Vẫn có thể chạy không gắn Block.</p>
                ) : (
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Chọn Block">
                    {blocks.map(block => {
                      const selected = active
                        ? activeBlockIds.includes(block.id)
                        : selectedBlockIds.includes(block.id);
                      return (
                        <button
                          key={block.id}
                          type="button"
                          disabled={disabled}
                          aria-pressed={selected}
                          title={block.name}
                          onClick={() => (active ? handleToggleActiveBlock(block.id) : toggleSelectedBlock(block.id))}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            selected
                              ? 'border-[#64c5eb] bg-[#64c5eb]/20 text-[#a6e3f7]'
                              : 'border-[#414b69] bg-[#22283e] text-[#a2b0cc] hover:border-[#64c5eb]/50 hover:text-white'
                          }`}
                        >
                          {selected && <Check size={11} aria-hidden="true" />}
                          {block.code}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              </WorkspaceDialog>
            )}

            {/* Primary Controls */}
            {canWrite && (
              <div className="flex w-full items-center gap-2">
                {active ? (
                  <>
                    <Button
                      type="button"
                      disabled={disabled}
                      onClick={() => sendCommand(active.status === 'RUNNING' ? 'pause' : 'resume')}
                      className="h-9 flex-1"
                    >
                      {active.status === 'RUNNING' ? (
                        <>
                          <Pause size={14} aria-hidden="true" /> Tạm dừng
                        </>
                      ) : (
                        <>
                          <Play size={14} aria-hidden="true" /> Tiếp tục
                        </>
                      )}
                    </Button>
                    <Button type="button" variant="outline" disabled={disabled} onClick={() => sendCommand('stop')} className="h-9">
                      <RotateCcw size={13} aria-hidden="true" /> Dừng sớm
                    </Button>
                  </>
                ) : timer.nextType === 'FOCUS' ? (
                  <Button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      start({
                        type: 'FOCUS',
                        ...(selectedBlockIds.length > 0 && { blockIds: selectedBlockIds }),
                      })
                    }
                    className="h-9 flex-1"
                  >
                    <Play size={14} aria-hidden="true" /> Bắt đầu tập trung
                  </Button>
                ) : (
                  (timer.nextType === 'SHORT_BREAK' || timer.nextType === 'LONG_BREAK') && (
                    <Button
                      type="button"
                      disabled={disabled}
                      onClick={() => start({ type: timer.nextType })}
                      className="h-9 flex-1"
                    >
                      <Play size={14} aria-hidden="true" />{' '}
                      {timer.nextType === 'SHORT_BREAK' ? 'Bắt đầu nghỉ ngắn' : 'Bắt đầu nghỉ dài'}
                    </Button>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* Preferences Footer */}
        {canWrite && timer && (
          <div className="flex flex-col gap-1.5 border-t border-[#94aed7]/13 pt-2.5 text-[11.5px] text-[#a2b0cc]">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-3.5 accent-[#64c5eb]"
                checked={autoContinue}
                onChange={event => toggleAutoContinue(event.currentTarget.checked)}
              />
              Tự động chuyển giữa tập trung và nghỉ
            </label>
            {pip.mode && (
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="size-3.5 accent-[#64c5eb]"
                  checked={autoPip}
                  onChange={event => toggleAutoPip(event.currentTarget.checked)}
                />
                Tự bật cửa sổ nổi khi chuyển trang
              </label>
            )}
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                className="size-3.5 accent-[#64c5eb]"
                checked={countdownSound}
                onChange={event => toggleCountdownSound(event.currentTarget.checked)}
              />
              Âm thanh đếm ngược 3 giây
            </label>
            {notifications === 'default' && (
              <Button
                type="button"
                variant="outline"
                className="mt-1 min-h-8 w-full px-2.5 text-xs"
                onClick={() => void enableNotifications()}
              >
                Bật thông báo màn hình
              </Button>
            )}
            {notifications === 'denied' && (
              <span className="text-[11px] text-[#f0b860]">
                Thông báo đang bị chặn trong cài đặt trình duyệt.
              </span>
            )}
          </div>
        )}
      </section>

      {/* Right Column: Stacked Tracking & History */}
      <div className="pomo-right-stack">
        <PomodoroTracking revision={historyRevision} />
        <PomodoroHistory revision={historyRevision} />
      </div>
    </div>
  );
}
