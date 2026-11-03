/**
 * Original Sour Buy mark: a phone silhouette whose screen is a citrus
 * cross-section. One crisp segment line runs past the rind like a hairline
 * crack — the brand in one glyph.
 */
export function LogoIcon({ className = "", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : "presentation"} aria-label={title} aria-hidden={title ? undefined : true}>
      <rect x="2" y="2" width="60" height="60" rx="16" fill="#173B30" />
      <rect x="18" y="8" width="28" height="48" rx="8" fill="#C6F36B" />
      <circle cx="32" cy="32" r="10.5" fill="#173B30" />
      <circle cx="32" cy="32" r="8" fill="#FFF3BD" />
      <g stroke="#173B30" strokeWidth="1.6" strokeLinecap="round">
        <line x1="32" y1="24.5" x2="32" y2="39.5" />
        <line x1="25.5" y1="28.2" x2="38.5" y2="35.8" />
        <line x1="25.5" y1="35.8" x2="38.5" y2="28.2" />
      </g>
      <path d="M46 14.5 L42.6 17.6 L43.4 20.2 L39.6 23.4" stroke="#173B30" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="28" y="11" width="8" height="2.4" rx="1.2" fill="#173B30" />
    </svg>
  );
}

export function Logo({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoIcon className="h-9 w-9 shrink-0" />
      <span className={`text-xl font-extrabold tracking-tight ${tone === "light" ? "text-cream" : "text-forest"}`}>Sour Buy</span>
    </span>
  );
}
