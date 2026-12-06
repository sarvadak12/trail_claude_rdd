export default function EmptyRoad({ className = "" }) {
  return (
    <svg viewBox="0 0 160 76" className={className} fill="none" aria-hidden="true">
      <path d="M22 72L66 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      <path d="M138 72L94 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.45" />
      <path
        d="M80 70L80 12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        opacity="0.5"
        className="road-dashes-svg"
      />
      <circle cx="80" cy="9" r="3" fill="currentColor" opacity="0.3" />
    </svg>
  );
}