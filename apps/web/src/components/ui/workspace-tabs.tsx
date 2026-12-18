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
        <div role="tablist" aria-label={label} className="flex shrink-0 flex-wrap gap-1.5 border-b border-slate-200 pb-2">
          {tabs.map((tab, index) => (
            <button key={tab.id} type="button" role="tab" id={`${id}-tab-${tab.id}`}
              aria-selected={current === tab.id} aria-controls={`${id}-panel-${tab.id}`}
              tabIndex={current === tab.id ? 0 : -1} onClick={() => select(tab.id)}
              onKeyDown={event => handleKey(event, index)}
              className="min-h-9 rounded-lg px-3 text-sm font-semibold text-slate-700 outline-none hover:bg-white focus-visible:ring-2 focus-visible:ring-teal-600 aria-selected:bg-teal-800 aria-selected:text-white">
              {tab.label}
            </button>
          ))}
        </div>
      )}
      {tabs.map(tab => (
        <div key={tab.id} id={`${id}-panel-${tab.id}`} role={tabs.length > 1 ? 'tabpanel' : 'region'}
          aria-labelledby={tabs.length > 1 ? `${id}-tab-${tab.id}` : undefined}
          aria-label={tabs.length === 1 ? tab.label : undefined}
          tabIndex={current === tab.id ? 0 : -1} hidden={current !== tab.id}
          className={tab.scroll === false ? 'workspace-panel overflow-visible' : 'workspace-panel'}>
          {(current === tab.id || visited.has(tab.id)) && tab.content}
        </div>
      ))}
    </div>
  );
}
