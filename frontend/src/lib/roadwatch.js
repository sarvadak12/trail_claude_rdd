export const DAMAGE_TYPES = [
  { value: "pothole", label: "Pothole" },
  { value: "longitudinal_crack", label: "Longitudinal Crack" },
  { value: "transverse_crack", label: "Transverse Crack" },
  { value: "alligator_crack", label: "Alligator Crack" },
  { value: "other_corruption", label: "Other Corruption" },
];

export function slug(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const DAMAGE_ALIASES = {
  pothole: ["pothole", "potholes", "pot_hole", "pot_holes", "hole", "holes", "depression", "pothole_damage"],
  longitudinal_crack: [
    "longitudinal",
    "longitudinal_crack",
    "longitudinal_cracks",
    "long_crack",
    "long_cracks",
    "linear_crack",
    "line_crack",
    "longitudinalcrack",
  ],
  transverse_crack: [
    "transverse",
    "transverse_crack",
    "transverse_cracks",
    "cross_crack",
    "cross_cracks",
    "transversal_crack",
  ],
  alligator_crack: [
    "alligator",
    "alligator_crack",
    "alligator_cracks",
    "crocodile_crack",
    "fatigue_crack",
    "fatigue_cracking",
    "map_crack",
    "block_crack",
  ],
  other_corruption: [
    "other",
    "others",
    "other_corruption",
    "other_damage",
    "corruption",
    "misc",
    "miscellaneous",
    "unknown",
    "edge_damage",
    "raveling",
    "ravelling",
    "patching",
    "rutting",
  ],
};

const ALIAS_LOOKUP = Object.entries(DAMAGE_ALIASES).reduce((accumulator, [key, aliases]) => {
  aliases.forEach((alias) => {
    accumulator[slug(alias)] = key;
  });
  return accumulator;
}, {});

export function normalizeDamageKey(value) {
  // Model class names carry an RDD2022 code prefix ("D44_other_corruption"); drop it.
  const key = slug(value).replace(/^d\d+_/, "");
  if (!key) return null;
  if (ALIAS_LOOKUP[key]) return ALIAS_LOOKUP[key];
  if (key.includes("corruption") || key === "other" || key.startsWith("other_")) return "other_corruption";
  if (key.includes("alligator") || key.includes("crocodile") || key.includes("fatigue")) return "alligator_crack";
  if (key.includes("pothole") || key.includes("pot_hole")) return "pothole";
  if (key.includes("longitudinal") || key.includes("linear_crack") || key.includes("line_crack")) {
    return "longitudinal_crack";
  }
  if (key.includes("transverse") || key.includes("cross_crack")) return "transverse_crack";
  return null;
}

export function damageLabel(value, fallback = null) {
  const key = normalizeDamageKey(value);
  if (key) {
    const match = DAMAGE_TYPES.find((type) => type.value === key);
    if (match) return match.label;
  }
  if (typeof fallback === "string" && fallback.trim()) return fallback.trim();
  if (typeof value === "string" && value.trim() && !key) return value.trim();
  return "Road damage";
}

const STATUS_META = {
  new: { label: "New", className: "bg-primary text-primary-foreground" },
  open: { label: "Open", className: "bg-primary text-primary-foreground" },
  detected: { label: "Detected", className: "bg-secondary text-secondary-foreground" },
  pending: { label: "Pending review", className: "bg-secondary text-secondary-foreground" },
  in_progress: { label: "In progress", className: "bg-accent text-accent-foreground" },
  verified: { label: "Verified", className: "bg-accent text-accent-foreground" },
  resolved: { label: "Resolved", className: "bg-muted text-foreground" },
  closed: { label: "Closed", className: "bg-muted text-muted-foreground" },
  rejected: { label: "Rejected", className: "bg-destructive/15 text-destructive" },
};

export function statusMeta(value) {
  const key = slug(value);
  if (!key) return null;
  return STATUS_META[key] || { label: String(value), className: "bg-muted text-muted-foreground" };
}

export function toDate(value) {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") {
    const milliseconds = value < 1e12 ? value * 1000 : value;
    const fromNumber = new Date(milliseconds);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDate(value) {
  const date = toDate(value);
  if (!date) return null;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(value) {
  const date = toDate(value);
  if (!date) return null;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatNumber(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value.toLocaleString();
}

export function formatConfidence(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const percent = value <= 1 ? value * 100 : value;
  return `${Math.round(percent)}%`;
}

export const DETERIORATION_PERIODS = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];