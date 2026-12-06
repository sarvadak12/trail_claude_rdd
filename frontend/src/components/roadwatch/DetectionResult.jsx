import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarDays, Hash, ListChecks, MapPin, RefreshCw, Activity } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import DetectionImage from "@/components/roadwatch/DetectionImage";
import DetectionList from "@/components/roadwatch/DetectionList";
import { formatDateTime, formatNumber } from "@/lib/roadwatch";
import { LOCATION_SOURCES, formatCoords } from "@/lib/geo";

/* ── chart helpers (only rendered when detections exist) ──────────────── */
const SEV_COLORS  = { high: "#ef4444", medium: "#f97316", low: "#eab308" };
const TYPE_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#3b82f6", "#ec4899"];

function QualityGauge({ score, category, color }) {
  const pct = Math.max(0, Math.min(100, score ?? 0));
  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 shrink-0">
        <svg viewBox="0 0 36 36" className="w-full h-full -rotate-90">
          <circle cx="18" cy="18" r="15.9" fill="none" stroke="currentColor" strokeWidth="3" className="text-muted" />
          <circle
            cx="18" cy="18" r="15.9" fill="none"
            stroke={color ?? "hsl(var(--primary))"} strokeWidth="3"
            strokeDasharray={`${pct} 100`}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold leading-none" style={{ color: color ?? "hsl(var(--primary))" }}>{score}</span>
          <span className="text-[10px] text-muted-foreground">/100</span>
        </div>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">Road quality</p>
        {category ? <p className="text-base font-semibold" style={{ color: color ?? "hsl(var(--primary))" }}>{category}</p> : null}
      </div>
    </div>
  );
}

function SeverityRow({ severity_summary = {} }) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      {["high", "medium", "low"].map((s) => (
        <div key={s} className="rounded-[12px] bg-muted px-3 py-2">
          <p className="text-lg font-bold" style={{ color: SEV_COLORS[s] }}>{severity_summary[s] ?? 0}</p>
          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{s}</p>
        </div>
      ))}
    </div>
  );
}

function ScoreBreakdown({ breakdown, score, version, activeIndex = null, onActiveChange = null }) {
  const rows = Array.isArray(breakdown?.detections) ? breakdown.detections : [];
  if (!rows.length) return null;
  const label = (v) => String(v ?? "").replace(/_/g, " ");
  return (
    <div className="mt-8 rounded-[20px] border border-border/60 bg-muted/40 p-5">
      <p className="text-sm font-semibold">How this score was calculated</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Each defect removes <span className="font-mono">40 × type weight × size factor × confidence</span> points.
        The largest counts fully, the next ×0.7, then ×0.49 … so many small cracks never outweigh one big pothole.
        {version ? ` (${version})` : ""}
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-medium">Defect</th>
              <th className="py-1 pr-3 font-medium">Size</th>
              <th className="py-1 pr-3 font-medium">Severity</th>
              <th className="py-1 pr-3 font-medium text-right">Weight</th>
              <th className="py-1 pr-3 font-medium text-right">Size factor</th>
              <th className="py-1 pr-3 font-medium text-right">Conf.</th>
              <th className="py-1 pr-3 font-medium text-right">Deduct</th>
              <th className="py-1 font-medium text-right">Applied</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.index}
                onMouseEnter={onActiveChange ? () => onActiveChange(r.index) : undefined}
                onMouseLeave={onActiveChange ? () => onActiveChange(null) : undefined}
                className={`border-t border-border/50 transition-colors duration-200 ${activeIndex === r.index ? "bg-accent" : ""}`}
              >
                <td className="py-1.5 pr-3 capitalize">{label(r.class_name)}</td>
                <td className="py-1.5 pr-3 capitalize">{r.size} ({(r.affected_area_ratio * 100).toFixed(1)}%)</td>
                <td className="py-1.5 pr-3 capitalize" style={{ color: SEV_COLORS[r.severity] }}>{r.severity}</td>
                <td className="py-1.5 pr-3 text-right">{r.type_weight}</td>
                <td className="py-1.5 pr-3 text-right">{r.size_factor}</td>
                <td className="py-1.5 pr-3 text-right">{Math.round(r.confidence * 100)}%</td>
                <td className="py-1.5 pr-3 text-right">{r.deduct}</td>
                <td className="py-1.5 text-right">−{r.applied_deduct} <span className="text-muted-foreground">(×{r.rank_weight})</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-border font-semibold">
              <td className="py-1.5" colSpan={7}>Score = 100 − {breakdown.total_deduct}</td>
              <td className="py-1.5 text-right">{score}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/* ── main component ─────────────────────────────────────────────────────── */
const LIFECYCLE_TONES = {
  info: "bg-accent text-accent-foreground",
  ok: "bg-primary text-primary-foreground",
  warn: "bg-secondary text-secondary-foreground",
  error: "bg-destructive/15 text-destructive",
};

export default function DetectionResult({
  result,
  previewUrl,
  fileName,
  onReset,
  address,
  reportId = null,
  displayId = null,
  analyzedAt = null,
  lifecycle = null,
  location = null, // confirmed location only: { lat, lng, source, accuracy }
  actions = null,
  children = null,
}) {
  const reduce = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(null);   // defect in focus: links photo, list and breakdown
  const detections = result?.detections || [];
  const annotated  = result?.annotatedImageUrl || null;
  const image      = annotated || result?.imageUrl || previewUrl || null;
  const place      = address || result?.location?.name || result?.location?.address || null;

  // Everything below is exactly what the analysis service returned (see normalizeAnalysis).
  const quality_score = result?.qualityScore ?? result?.quality_score ?? null;
  const quality_category = result?.qualityCategory ?? result?.quality_category ?? null;
  const quality_color = result?.qualityColor ?? result?.quality_color ?? null;
  const severity_summary = result?.severitySummary ?? result?.severity_summary ?? {};
  const damage_type_summary = result?.damageTypeSummary ?? result?.damage_type_summary ?? {};
  const recommendations = Array.isArray(result?.raw?.recommendations)
    ? result.raw.recommendations.filter((item) => typeof item === "string" && item.trim())
    : [];

  const hasDetections  = detections.length > 0;
  const hasQualityData = quality_score != null;
  const when = formatDateTime(analyzedAt) || formatDateTime(result?.createdAt);

  /* chart data */
  const sevData = Object.entries(severity_summary)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ name: k.charAt(0).toUpperCase() + k.slice(1), value: v, fill: SEV_COLORS[k] ?? "#94a3b8" }));

  const typeData = Object.entries(damage_type_summary).map(([k, v], i) => ({
    name: k.replace(/_/g, " "),
    count: v,
    fill: TYPE_COLORS[i % TYPE_COLORS.length],
  }));

  return (
    <motion.section
      aria-labelledby="report-heading"
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="mt-10 rounded-[28px] border border-white/60 bg-card/80 p-6 text-card-foreground shadow-sm backdrop-blur-md sm:p-8"
    >
      {/* ── original header ── */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold">Road analysis report</p>
            {lifecycle ? (
              <span
                role="status"
                className={`rounded-full px-3 py-1 text-xs font-semibold ${LIFECYCLE_TONES[lifecycle.tone] || LIFECYCLE_TONES.info}`}
              >
                {lifecycle.label}
              </span>
            ) : null}
          </div>
          <h2 id="report-heading" className="mt-3 text-3xl font-medium tracking-[-.03em] sm:text-4xl">
            {hasDetections
              ? `${detections.length} ${detections.length === 1 ? "detection" : "detections"} found`
              : "Analysis complete"}
          </h2>
          <p className="mt-3 max-w-xl leading-relaxed text-muted-foreground">
            {result?.summary
              ? result.summary
              : hasDetections
              ? "These are the damages returned by the RoadWatch analysis service for this image."
              : "The analysis service returned no detections for this image."}
          </p>
        </div>
        {onReset ? (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Analyze another image
          </button>
        ) : null}
      </div>

      {actions ? <div className="mt-6">{actions}</div> : null}

      {/* ── original two-column layout ── */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
        <DetectionImage
          imageUrl={image}
          detections={detections}
          showBoxes={!annotated}
          activeIndex={activeIndex}
          onActiveChange={setActiveIndex}
          alt={fileName ? `Analyzed road image: ${fileName}` : "Analyzed road image"}
          naturalSize={
            result?.image_width && result?.image_height
              ? { width: result.image_width, height: result.image_height }
              : result?.imageWidth && result?.imageHeight
              ? { width: result.imageWidth, height: result.imageHeight }
              : null
          }
        />

        <div className="space-y-4">
          {/* ── report facts ── */}
          <dl className="grid gap-3 text-sm">
            {reportId || result?.id ? (
              <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
                <Hash className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-semibold">{displayId || result.id}</span>
                  {reportId ? (
                    <span className="block truncate text-xs text-muted-foreground" title={reportId}>
                      {reportId}
                    </span>
                  ) : null}
                </span>
              </div>
            ) : null}
            {when ? (
              <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
                <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>Analysed {when}</span>
              </div>
            ) : null}
            <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
              <Activity className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                {typeof result?.count === "number" ? formatNumber(result.count) : detections.length}{" "}
                {(typeof result?.count === "number" ? result.count : detections.length) === 1 ? "detection" : "detections"} returned
              </span>
            </div>
            {place ? (
              <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
                <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{place}</span>
              </div>
            ) : null}
            <div className="flex items-center gap-3 rounded-[16px] bg-muted px-4 py-3">
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {location ? (
                <span>
                  <span className="block font-semibold tabular-nums">{formatCoords(location.lat, location.lng)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {LOCATION_SOURCES[location.source]?.label || "Location"} · confirmed
                  </span>
                </span>
              ) : (
                <span className="text-muted-foreground">Location: not added</span>
              )}
            </div>
          </dl>

          {/* ── NEW: quality score gauge + severity counts ── */}
          {hasQualityData ? (
            <div className="rounded-[16px] border border-border/60 px-4 py-4 space-y-3">
              <QualityGauge score={quality_score} category={quality_category} color={quality_color} />
              {hasDetections && <SeverityRow severity_summary={severity_summary} />}
            </div>
          ) : null}

          {/* ── original detection list ── */}
          <DetectionList
            detections={detections}
            activeIndex={activeIndex}
            onActiveChange={setActiveIndex}
            heading={
              hasDetections && typeof result?.count === "number" && result.count !== detections.length
                ? `Detected damage · ${formatNumber(result.count)} reported by the service`
                : "Detected damage"
            }
            emptyText="Nothing in this image was flagged as road damage. Try another image, or report the road so the location is recorded."
          />
        </div>
      </div>

      {/* ── recommendations: only what the service returned ── */}
      <div className="mt-8 rounded-[20px] border border-border/60 bg-muted/40 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          Recommendations
        </p>
        {recommendations.length ? (
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {recommendations.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Not available — the analysis service did not return any.</p>
        )}
      </div>

      <ScoreBreakdown
        breakdown={result?.scoreBreakdown ?? result?.raw?.score_breakdown}
        score={quality_score}
        version={result?.scoringVersion ?? result?.raw?.scoring_version}
        activeIndex={activeIndex}
        onActiveChange={setActiveIndex}
      />

      {/* ── NEW: charts section (only when detections exist) ── */}
      {hasDetections && (sevData.length > 0 || typeData.length > 0) ? (
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {/* severity bar chart */}
          {sevData.length > 0 ? (
            <div className="rounded-[20px] border border-border/60 bg-muted/40 p-5">
              <p className="text-sm font-semibold mb-4">Severity breakdown</p>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={sevData} margin={{ top: 4, right: 8, left: -20, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border, #e2e8f0)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                  <Bar dataKey="value" name="Count" radius={[4, 4, 0, 0]}>
                    {sevData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}

          {/* damage type pie / bar */}
          {typeData.length > 0 ? (
            <div className="rounded-[20px] border border-border/60 bg-muted/40 p-5">
              <p className="text-sm font-semibold mb-4">Damage types</p>
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={typeData} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border, #e2e8f0)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={90} />
                  <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />
                  <Bar dataKey="count" name="Count" radius={[0, 4, 4, 0]}>
                    {typeData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : null}
        </div>
      ) : null}

      {children ? <div className="mt-8 space-y-6">{children}</div> : null}
    </motion.section>
  );
}
