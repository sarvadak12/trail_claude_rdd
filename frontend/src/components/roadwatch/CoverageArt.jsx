/* Small original illustrations for the Overview section. Colours come from the theme (CSS variables),
   so they work in light and dark mode. Decorative: hidden from screen readers. */

const P = "hsl(var(--primary))";
const BG = "hsl(var(--background))";
const CARD = "hsl(var(--card))";
const MUTED = "hsl(var(--muted))";
const LINE = "hsl(var(--border))";
const RED = "#d9534f";
const AMBER = "#e0a33a";
const GREEN = "#2f9e74";

/** Road in perspective with a pothole and its detected outline. */
export function RoadScene({ className = "" }) {
  return (
    <svg viewBox="0 0 320 150" className={className} aria-hidden="true">
      <rect width="320" height="150" fill={MUTED} />
      <rect width="320" height="52" fill={BG} />
      <circle cx="268" cy="24" r="11" fill={AMBER} opacity=".55" />
      <path d="M0 52 Q60 40 110 48 T220 44 T320 50 V52 H0Z" fill={LINE} opacity=".7" />
      <path d="M118 52 L202 52 L300 150 L20 150 Z" fill={P} opacity=".85" />
      <path d="M160 58 L160 70 M160 82 L160 98 M160 112 L160 136" stroke={CARD} strokeWidth="3" strokeLinecap="round" opacity=".8" />
      <ellipse cx="208" cy="118" rx="30" ry="11" fill="#1b1f1d" opacity=".75" />
      <ellipse cx="208" cy="116" rx="22" ry="6" fill="#3b4440" opacity=".7" />
      <ellipse cx="208" cy="118" rx="36" ry="16" fill="none" stroke={RED} strokeWidth="2.5" strokeDasharray="5 4" />
      <rect x="176" y="92" width="52" height="13" rx="6.5" fill={RED} />
      <text x="202" y="101.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff" fontFamily="inherit">Pothole</text>
      <path d="M92 104 l10 6 l-4 9 l12 7" stroke="#1b1f1d" strokeWidth="1.6" fill="none" opacity=".6" />
    </svg>
  );
}

/** Damage types: crack line, crack network, pothole. */
export function DamageArt({ className = "" }) {
  return (
    <svg viewBox="0 0 160 72" className={className} aria-hidden="true">
      <rect width="160" height="72" rx="10" fill={MUTED} />
      <path d="M14 14 l8 10 l-3 9 l9 12 l-2 10 l6 8" stroke={P} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <g stroke={P} strokeWidth="1.8" fill="none" opacity=".9">
        <path d="M56 18 l10 6 l12 -4 l8 10 l-6 12 l-12 2 l-8 -10 z" />
        <path d="M66 24 l2 14 l-10 6 M78 20 l2 20 l8 -2 M68 38 l12 2" />
      </g>
      <ellipse cx="128" cy="40" rx="18" ry="11" fill="#1b1f1d" opacity=".7" />
      <ellipse cx="128" cy="40" rx="24" ry="16" fill="none" stroke={RED} strokeWidth="2" strokeDasharray="4 3" />
    </svg>
  );
}

/** A small map with damage pins. */
export function MapArt({ className = "" }) {
  return (
    <svg viewBox="0 0 160 72" className={className} aria-hidden="true">
      <rect width="160" height="72" rx="10" fill={MUTED} />
      <path d="M0 50 C40 40 60 62 100 48 S150 30 160 36" stroke={CARD} strokeWidth="8" fill="none" />
      <path d="M44 0 C50 30 30 50 40 72" stroke={CARD} strokeWidth="6" fill="none" />
      <path d="M120 0 L112 72" stroke={CARD} strokeWidth="5" fill="none" />
      {[
        [40, 34, RED], [98, 40, AMBER], [118, 18, GREEN], [70, 56, AMBER],
      ].map(([x, y, c], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M0 0 C-7 -8 -7 -16 0 -18 C7 -16 7 -8 0 0Z" fill={c} />
          <circle cy="-12" r="2.6" fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

/** Stacked report cards. */
export function ReportsArt({ className = "" }) {
  return (
    <svg viewBox="0 0 160 72" className={className} aria-hidden="true">
      <rect width="160" height="72" rx="10" fill={MUTED} />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${34 + i * 14} ${10 + i * 7})`}>
          <rect width="64" height="44" rx="6" fill={CARD} stroke={LINE} />
          <rect x="6" y="6" width="18" height="14" rx="3" fill={P} opacity=".75" />
          <rect x="28" y="8" width="28" height="4" rx="2" fill={LINE} />
          <rect x="28" y="15" width="20" height="4" rx="2" fill={LINE} />
          <rect x="6" y="27" width="50" height="4" rx="2" fill={LINE} />
          <rect x="6" y="34" width="34" height="4" rx="2" fill={LINE} />
        </g>
      ))}
    </svg>
  );
}

/** Condition score over time, falling then recovering after repair. */
export function TrendArt({ className = "" }) {
  return (
    <svg viewBox="0 0 160 72" className={className} aria-hidden="true">
      <rect width="160" height="72" rx="10" fill={MUTED} />
      <path d="M16 58 H146" stroke={LINE} strokeWidth="1.5" />
      <path d="M16 22 L46 30 L76 46 L100 52 L124 24 L146 18" stroke={P} strokeWidth="2.6" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M16 22 L46 30 L76 46 L100 52 L124 24 L146 18 V58 H16Z" fill={P} opacity=".12" />
      <circle cx="100" cy="52" r="4" fill={AMBER} />
      <circle cx="124" cy="24" r="4" fill={GREEN} />
      <path d="M112 12 v8" stroke={GREEN} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
