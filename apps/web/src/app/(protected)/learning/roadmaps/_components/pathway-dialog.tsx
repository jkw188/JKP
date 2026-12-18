import type { LearningReviewResult, LearningScheduleDto } from '@jkp/contracts';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

export type PathwayAction =
  | { mode: 'settings' }
  | { mode: 'move' | 'remove' | 'review'; session: LearningScheduleDto['sessions'][number] };

const titles = {
  move: 'Đổi ngày học', remove: 'Gỡ buổi học khỏi lịch',
  review: 'Đánh giá mức độ nhớ', settings: 'Cài đặt lịch học',
};

const ratings = [
  '0 · Không nhớ gì', '1 · Sai, nhận ra khi xem đáp án', '2 · Sai, đáp án có vẻ quen',
  '3 · Đúng nhưng rất khó nhớ', '4 · Đúng sau khi suy nghĩ', '5 · Đúng ngay',
];

const calendarDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'long', timeZone: 'UTC' });

export function PathwayDialog({ action, schedule, lessonTitle, busy, saving, error, preview, onPreview, onReviewChange, onSubmit, onClose }: {
  action: PathwayAction;
  schedule: LearningScheduleDto;
  lessonTitle?: string;
  busy: boolean;
  saving: boolean;
  error: string;
  preview?: LearningReviewResult;
  onPreview: (form: HTMLFormElement) => Promise<void>;
  onReviewChange: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  return (
    <WorkspaceDialog size="md" title={titles[action.mode]} onClose={onClose}>
      <form onSubmit={onSubmit} onChange={action.mode === 'review' ? onReviewChange : undefined}>
        <fieldset disabled={busy} className="space-y-4">
          {action.mode === 'settings' && (
            <label className="block space-y-1 text-sm font-semibold">
              <span>Ngày bắt đầu (Ngày 1)</span>
              <input className="form-input" type="date" name="startDate" max="9999-12-31" defaultValue={schedule.settings.startDate ?? ''} />
              <span className="block text-xs font-normal text-slate-600">Mốc để đánh số ngày. Nếu để trống, JKP dùng ngày đầu tiên trong lịch.</span>
            </label>
          )}
          {action.mode === 'move' && (
            <label className="block space-y-1 text-sm font-semibold">
              <span>Ngày học</span>
              <input className="form-input" type="date" name="date" max="9999-12-31"
                defaultValue={action.session.date} required />
            </label>
          )}
          {action.mode === 'review' && (
            <>
              <p className="wrap-break-word text-sm font-semibold">{lessonTitle}</p>
              <label className="block space-y-1 text-sm font-semibold">
                <span>Ngày thực sự học hoặc ôn</span>
                <input className="form-input" type="date" name="reviewedOn" max={schedule.today} defaultValue={schedule.today} required />
              </label>
              <label className="block space-y-1 text-sm font-semibold">
                <span>Bạn nhớ được đến mức nào?</span>
                <select className="form-input" name="quality" defaultValue="" required>
                  <option value="" disabled>Chọn mức độ nhớ</option>
                  {ratings.map((label, value) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <p className="text-xs text-slate-600">JKP dùng mức điểm này để xếp lần ôn tiếp theo theo SM‑2.</p>
              {preview?.scheduledOn && (
                <div role="status" className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950">
                  <p>Dự kiến xếp buổi ôn vào {calendarDate.format(new Date(preview.scheduledOn))}.</p>
                  {preview.dueOn !== preview.scheduledOn && <p>Ngày SM‑2 dự kiến là {calendarDate.format(new Date(preview.dueOn))}. Lịch đã dời tới ngày gần nhất chưa trùng bài này.</p>}
                </div>
              )}
            </>
          )}
          {action.mode === 'remove' && (
            <p className="wrap-break-word text-sm text-slate-700">Gỡ buổi <strong>{lessonTitle}</strong> khỏi lịch?</p>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="workspace-form-actions">
            <Button type="submit">{saving ? 'Đang lưu…' : action.mode === 'remove' ? 'Gỡ lịch' : 'Lưu'}</Button>
            {action.mode === 'review' && <Button type="button" variant="outline" onClick={event => {
              if (event.currentTarget.form) void onPreview(event.currentTarget.form);
            }}>Xem trước buổi ôn</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Hủy</Button>
          </div>
        </fieldset>
      </form>
    </WorkspaceDialog>
  );
}
