export function BrandMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect width="32" height="32" rx="9" fill="#203654" />
      <g strokeWidth="2">
        <path d="M5 21l11 5 11-5" stroke="#419edb" />
        <path d="M5 16l11 5 11-5" stroke="#64c5eb" />
        <path d="m5 11 11-5 11 5-11 5z" stroke="#a6e3f7" fill="#42a7d6" />
      </g>
    </svg>
  );
}

export function BrandWordmark({ showSub = true }: { showSub?: boolean }) {
  return (
    <span className="header-brand">
      <span className="jk-wordmark">
        Ji<span>Kang</span>
      </span>
      {showSub && <span className="brand-sub">Productivity</span>}
    </span>
  );
}

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <BrandMark size={32} />
      <BrandWordmark showSub />
    </div>
  );
}
