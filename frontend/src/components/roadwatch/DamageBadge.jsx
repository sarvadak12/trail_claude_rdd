import { damageLabel } from "@/lib/roadwatch";

export default function DamageBadge({ value, fallback, className = "" }) {
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
      {damageLabel(value, fallback)}
    </span>
  );
}