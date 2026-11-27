export function LogoMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gc-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#8b7dff" />
          <stop offset="100%" stopColor="#5b49d9" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#gc-logo)" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="8.5" fill="none" stroke="white" strokeOpacity="0.22" />
      <rect x="8" y="17.5" width="4" height="6.5" rx="1.3" fill="white" fillOpacity="0.55" />
      <rect x="14" y="13" width="4" height="11" rx="1.3" fill="white" fillOpacity="0.78" />
      <rect x="20" y="8" width="4" height="16" rx="1.3" fill="white" />
    </svg>
  );
}
