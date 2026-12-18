import { blockingImportTimeSchema, blockingWeekdaySchema, type Block, type BlockingSchedule, type BlockingWeekday } from '@jkp/contracts';
import { z } from 'zod';

export const clockTimeInputSchema = z.string()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, 'Nhập giờ theo dạng HH:mm.')
  .transform(value => {
    const [hours, minutes] = value.split(':').map(Number);
    return hours * 60 + minutes;
  });

export const blockingWeekdayLabels: Record<BlockingWeekday, string> = {
  1: 'Thứ Hai',
  2: 'Thứ Ba',
  3: 'Thứ Tư',
  4: 'Thứ Năm',
  5: 'Thứ Sáu',
  6: 'Thứ Bảy',
  7: 'Chủ nhật',
};

export function formatBlockingTime(minute: number): string {
  const hours = Math.floor(minute / 60).toString().padStart(2, '0');
  return `${hours}:${(minute % 60).toString().padStart(2, '0')}`;
}

export const blockingDraftRowSchema = z.object({
  weekday: blockingWeekdaySchema,
  startMinute: clockTimeInputSchema,
  endMinute: clockTimeInputSchema,
  blockCode: z.string(),
  note: z.string().transform(note => note === '' ? undefined : note),
}).transform(({ weekday, ...slot }, context) => {
  const result = blockingImportTimeSchema.safeParse(slot);
  if (!result.success) {
    for (const issue of result.error.issues) context.addIssue({ code: 'custom', path: issue.path, message: issue.message });
    return z.NEVER;
  }
  return { weekday, ...result.data };
});

export type BlockingDraftRow = z.input<typeof blockingDraftRowSchema>;
export const blockingSchedulePath = '/blocking/schedule';
export const blockingImportPath = '/blocking/schedule/import';
export const blockCatalogPath = '/blocking/blocks';

export function scheduleRows(schedule: BlockingSchedule, blocks: Block[]): BlockingDraftRow[] {
  const codesById = new Map(blocks.map(block => [block.id, block.code]));
  return schedule.days.flatMap(day => day.slots.map(slot => ({
    weekday: day.weekday,
    startMinute: formatBlockingTime(slot.startMinute),
    endMinute: formatBlockingTime(slot.endMinute),
    blockCode: codesById.get(slot.blockId) ?? '',
    note: slot.note ?? '',
  })));
}
