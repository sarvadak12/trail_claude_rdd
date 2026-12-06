import { statusMeta } from "@/lib/roadwatch";

export default function StatusBadge({ value, className = "" }) {
  const meta = statusMeta(value);
  if (!meta) return null;
  return (
    <span className={`rounded-full px-3 py-1 text-xs font-semibold ${meta.className} ${className}`}>
      {meta.label}
    </span>
  );
}