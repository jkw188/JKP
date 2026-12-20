'use client';

import { Glyph } from '@/components/ui/glyph';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

export interface ShortcutPageOption {
  href: string;
  label: string;
  group: string;
}

const shortcutHints: Record<string, string> = {
  '/pomodoro': 'Tập trung & Tracking',
  '/plan-tracking/daily': 'Đánh dấu Action ngày',
  '/task-assignments': 'Bảng 4 nhóm ưu tiên',
};

const shortcutKeys = ['F1', 'F2', 'F3'] as const;
const preferredDefaults = [
  '/pomodoro',
  '/plan-tracking/daily',
  '/task-assignments',
  '/action-plan',
  '/blocking',
  '/reflections',
  '/performance-report',
];

function storageKey(userId: string) {
  return `jkp.dashboard.shortcuts.${userId}`;
}

function buildDefaultHrefs(availablePages: ShortcutPageOption[]): string[] {
  const allowed = new Set(availablePages.map(page => page.href));
  const picked: string[] = [];

  for (const href of preferredDefaults) {
    if (allowed.has(href) && !picked.includes(href)) {
      picked.push(href);
      if (picked.length === 3) return picked;
    }
  }
  for (const page of availablePages) {
    if (!picked.includes(page.href)) {
      picked.push(page.href);
      if (picked.length === 3) return picked;
    }
  }
  return picked;
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function DashboardShortcuts({
  userId,
  availablePages,
}: {
  userId: string;
  availablePages: ShortcutPageOption[];
}) {
  const router = useRouter();
  const toast = useToast();
  const defaultHrefs = useMemo(() => buildDefaultHrefs(availablePages), [availablePages]);
  const [selectedHrefs, setSelectedHrefs] = useState<string[]>(defaultHrefs);
  const [configuring, setConfiguring] = useState(false);
  const [draftHrefs, setDraftHrefs] = useState<string[]>(defaultHrefs);

  const pageByHref = useMemo(
    () => new Map(availablePages.map(page => [page.href, page])),
    [availablePages],
  );

  const groupedOptions = useMemo(() => {
    const groups = new Map<string, ShortcutPageOption[]>();
    for (const page of availablePages) {
      const list = groups.get(page.group) ?? [];
      list.push(page);
      groups.set(page.group, list);
    }
    return [...groups.entries()];
  }, [availablePages]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey(userId));
      if (!raw) {
        setSelectedHrefs(defaultHrefs);
        return;
      }
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        setSelectedHrefs(defaultHrefs);
        return;
      }
      const resolved = shortcutKeys.map((_, index) => {
        const candidate = parsed[index];
        if (typeof candidate === 'string' && pageByHref.has(candidate)) return candidate;
        return defaultHrefs[index] ?? availablePages[0]?.href ?? '';
      }).filter(Boolean);
      setSelectedHrefs(resolved.length > 0 ? resolved : defaultHrefs);
    } catch {
      setSelectedHrefs(defaultHrefs);
    }
  }, [userId, defaultHrefs, pageByHref, availablePages]);

  const shortcuts = useMemo(
    () => shortcutKeys.map((key, index) => {
      const href = selectedHrefs[index] ?? defaultHrefs[index];
      const page = href ? pageByHref.get(href) : undefined;
      return { key, page };
    }).filter((entry): entry is { key: (typeof shortcutKeys)[number]; page: ShortcutPageOption } => Boolean(entry.page)),
    [selectedHrefs, defaultHrefs, pageByHref],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      const index = shortcutKeys.indexOf(event.key as (typeof shortcutKeys)[number]);
      if (index === -1) return;
      if (isEditableTarget(event.target)) return;
      if (document.querySelector('dialog[open]')) return;

      const target = shortcuts[index];
      if (!target) return;

      event.preventDefault();
      router.push(target.page.href);
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcuts, router]);

  function openConfigurator() {
    setDraftHrefs(shortcutKeys.map((_, index) => selectedHrefs[index] ?? defaultHrefs[index] ?? ''));
    setConfiguring(true);
  }

  function saveConfiguration() {
    const cleaned = shortcutKeys.map((_, index) => {
      const candidate = draftHrefs[index];
      return candidate && pageByHref.has(candidate)
        ? candidate
        : (defaultHrefs[index] ?? availablePages[0]?.href ?? '');
    }).filter(Boolean);

    setSelectedHrefs(cleaned);
    try {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(cleaned));
    } catch {
      // Ignore storage quota / private mode errors
    }
    setConfiguring(false);
    toast.success('Đã lưu 3 lối tắt Dashboard.');
  }

  if (availablePages.length === 0) return null;

  return (
    <>
      <section aria-labelledby="dashboard-shortcuts-title" className="card shortcuts flex h-full">
        <h2 id="dashboard-shortcuts-title" className="section-title-accent shrink-0">Lối tắt</h2>
        <div className="shortcut-list">
          {shortcuts.map(({ key, page }) => (
            <Link key={key} href={page.href} aria-keyshortcuts={key} title={`${page.label} · ${page.group}`} className="shortcut-tile">
              <kbd className="keycap">{key}</kbd>
              <span className="min-w-0">
                <span className="shortcut-tile-title block truncate">{page.label}</span>
                <span className="shortcut-tile-sub truncate">{shortcutHints[page.href] ?? page.group}</span>
              </span>
            </Link>
          ))}
        </div>
        <button type="button" onClick={openConfigurator} className="icon-action-btn" title="Tùy chỉnh lối tắt" aria-label="Tùy chỉnh lối tắt">
          <Glyph name="gear" />
        </button>
      </section>

      {configuring && (
        <WorkspaceDialog title="Tùy chỉnh lối tắt (F1 – F3)" size="md" onClose={() => setConfiguring(false)}>
          <form
            className="space-y-4"
            onSubmit={event => {
              event.preventDefault();
              saveConfiguration();
            }}
          >
            <p className="text-xs text-slate-600">
              Chọn 3 trang quan trọng để truy cập nhanh ngay trên Dashboard hoặc nhấn phím tắt F1, F2, F3.
            </p>
            <div className="space-y-3">
              {shortcutKeys.map((key, index) => (
                <div key={key} className="space-y-1">
                  <label htmlFor={`shortcut-slot-${key}`} className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <kbd className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs font-bold text-teal-800">
                      {key}
                    </kbd>
                    <span>Lối tắt {index + 1}</span>
                  </label>
                  <select
                    id={`shortcut-slot-${key}`}
                    value={draftHrefs[index] ?? ''}
                    onChange={event => {
                      const value = event.target.value;
                      setDraftHrefs(prev => prev.map((item, pos) => (pos === index ? value : item)));
                    }}
                    className="form-input py-2"
                  >
                    {groupedOptions.map(([groupName, options]) => (
                      <optgroup key={groupName} label={groupName}>
                        {options.map(option => (
                          <option key={option.href} value={option.href}>
                            {option.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="workspace-form-actions">
              <Button type="submit">Lưu lối tắt</Button>
              <Button type="button" variant="outline" onClick={() => setConfiguring(false)}>Hủy</Button>
            </div>
          </form>
        </WorkspaceDialog>
      )}
    </>
  );
}
