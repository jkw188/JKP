import { Layers3 } from 'lucide-react';

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-9 place-items-center rounded-lg bg-teal-800 text-white">
        <Layers3 size={19} aria-hidden="true" />
      </span>
      <span className="text-sm font-bold tracking-tight sm:text-base">JiKang Productivity</span>
    </div>
  );
}
