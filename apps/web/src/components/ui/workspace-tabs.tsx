'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';

type Tab = { id: string; label: string; content: ReactNode; scroll?: boolean };

export function WorkspaceTabs({ label, tabs }: {
  label: string; tabs: Tab[];
}) {
  const id = useId();
  const [selected, setSelected] = useState(tabs[0]?.id);
  const current = tabs.find(tab => tab.id === selected)?.id ?? tabs[0]?.id;
  const [visited, setVisited] = useState(() => new Set(current ? [current] : []));

  function select(tab: string) {
    setSelected(tab);
    setVisited(previous => previous.has(tab) ? previous : new Set([...previous, tab]));
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const destinations: Record<string, number> = {
      ArrowLeft: (index - 1 + tabs.length) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const target = destinations[event.key];
    if (target === undefined) return;
    const tab = tabs[target];
    event.preventDefault();
    select(tab.id);
    document.getElementById(`${id}-tab-${tab.id}`)?.focus();
  }

  return (
    <div className="workspace-tabs">
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label={label}
          className="inline-flex max-w-full shrink-0 items-center gap-0.5 self-start overflow-x-auto rounded-[4px] border border-[#94aed7]/15 bg-[#22283e] p-[3px]"
        >
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${id}-tab-${tab.id}`}
              aria-selected={current === tab.id}
              aria-controls={`${id}-panel-${tab.id}`}
              tabIndex={current === tab.id ? 0 : -1}
              onClick={() => select(tab.id)}
              onKeyDown={event => handleKey(event, index)}
              className="h-7 shrink-0 cursor-pointer rounded-[3px] border border-transparent px-3 text-xs font-semibold text-[#99a8c6] outline-none transition-all hover:bg-white/5 hover:text-[#f1f5fb] focus-visible:ring-2 focus-visible:ring-[#64c5eb]/60 aria-selected:border-[#64c5eb]/40 aria-selected:bg-[#64c5eb]/16 aria-selected:text-[#a6e3f7] aria-selected:shadow-[0_2px_8px_rgba(100,197,235,0.12)]"
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {tabs.map(tab => (
        <div
          key={tab.id}
          id={`${id}-panel-${tab.id}`}
          role={tabs.length > 1 ? 'tabpanel' : 'region'}
          aria-labelledby={tabs.length > 1 ? `${id}-tab-${tab.id}` : undefined}
          aria-label={tabs.length === 1 ? tab.label : undefined}
          tabIndex={current === tab.id ? 0 : -1}
          hidden={current !== tab.id}
          className={tab.scroll === false ? 'workspace-panel overflow-visible' : 'workspace-panel'}
        >
          {(current === tab.id || visited.has(tab.id)) && tab.content}
        </div>
      ))}
    </div>
  );
}
