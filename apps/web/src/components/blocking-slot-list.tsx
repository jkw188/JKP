import type { BlockingSlot } from '@jkp/contracts';
import { formatBlockingTime } from '@/lib/blocking';

export function BlockingSlotList({ slots }: { slots: BlockingSlot[] }) {
  if (!slots.length) return <p className="text-sm text-slate-600">Chưa có khối giờ.</p>;

  return (
    <ul className="divide-y divide-slate-100">
      {slots.map(slot => (
        <li key={slot.startMinute} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[8rem_1fr]">
          <span className="text-sm tabular-nums text-slate-600">
            {formatBlockingTime(slot.startMinute)}–{formatBlockingTime(slot.endMinute)}
          </span>
          <div className="min-w-0">
            <p className="wrap-anywhere text-sm font-semibold">{slot.label}</p>
            {slot.note && <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-600">{slot.note}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
