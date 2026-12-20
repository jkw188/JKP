const glyphs = {
  download: <path d="M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5"/>,
  upload: <path d="M4 16v4h16v-4M12 3v12M7 8l5-5 5 5"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h.2M8 17h1m3 0h1"/></>,
  tasks: <><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m7.5 12 3 3 6-6"/></>,
  target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
  timer: <><circle cx="12" cy="14" r="8"/><path d="M10 2h4m-2 0v3m6 3 2-2m-8 8 3-4"/></>,
  activity: <><path d="M2 13h4l4-10 4 18 4-11 1 3h3"/></>,
  arrow: <><path d="M6 18 18 6M7 6h11v11"/></>,
  pip: <><rect x="2" y="4" width="20" height="16" rx="3"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor" fillOpacity=".25"/></>,
  gear: <><path d="M10 2h4l.6 2.4 2 .9 2.2-1.2 2.7 3-1.4 2.2.7 1.7 2 1-.7 3.8-2.6.2-1.2 1.7.5 2.5-3.6 1.8-1.7-1.9h-2.9L9 22 5.3 20.2l.5-2.5L4.6 16 2 15.8 1.3 12l2-1 .7-1.7-1.4-2.2 2.7-3 2.2 1.2 2-.9Z"/><circle cx="12" cy="12" r="3.5"/></>,
  reset: <><path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h6"/></>,
  spark: <><path d="M10 4Q10.8 12 18 13Q10.8 14 10 22Q9 14 2 13Q9 12 10 4ZM19 1v6m-3-3h6" fill="currentColor" fillOpacity=".2"/></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
  search: <><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></>,
  mail: <><rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 7 9 6 9-6"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/></>,
  bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></>,
  window: <><rect x="3" y="4" width="18" height="16" rx="2.5"/><rect x="11" y="11" width="8" height="6" rx="1.5" fill="currentColor" fillOpacity="0.25"/></>,
};

export function Glyph({ name, size = 19, className }: {
  name: keyof typeof glyphs;
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className={className}
      fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round">
      {glyphs[name]}
    </svg>
  );
}
