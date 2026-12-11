import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { CalendarDays, Hash, ListChecks, MapPin, RefreshCw, Activity } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from "recharts";
import DetectionImage from "@/components/roadwatch/DetectionImage";
import DetectionList from "@/components/roadwatch/DetectionList";
import ConditionMeter from "@/components/roadwatch/ConditionMeter";
import { damageLabel, formatDateTime, formatNumber } from "@/lib/roadwatch";
import { LOCATION_SOURCES, formatCoords } from "@/lib/geo";

/* ── chart helpers (only rendered when detections exist) ──────────────── */
const SEV_COLORS  = { high: "#ef4444", medium: "#f97316", low: "#eab308" };
const TYPE_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#3b82f6", "#ec4899"];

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
  const lost = [...rows].sort((x, y) => (y.applied_deduct ?? 0) - (x.applied_deduct ?? 0));
  const coverageDeduct = Number(breakdown?.coverage_deduct ?? 0);
  const coverage = Number(breakdown?.coverage ?? 0);
  const cap = breakdown?.cap ?? null;
  const fmt = (n) => Number(n ?? 0).toFixed(1).replace(/\.0$/, "");
  const pointProps = (r) => ({
    onMouseEnter: onActiveChange ? () => onActiveChange(r.index) : undefined,
    onMouseLeave: onActiveChange ? () => onActiveChange(null) : undefined,
  });

  return (
    <div className="mt-8 rounded-[20px] border border-border/60 bg-muted/40 p-5">
      <p className="text-sm font-semibold">Where the points went</p>
      <p className="mt-1 text-xs text-muted-foreground">Every road starts at 100. Each defect takes points away; bigger, worse damage takes more.</p>

      {/* one bar of 100 points: what is left, then what each defect took */}
      <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-background" aria-hidden="true">
        <span className="h-full bg-primary/80" style={{ width: `${Math.max(0, Math.min(100, score ?? 0))}%` }} />
        {lost.map((r) => (
          <span
            key={r.index}
            className="h-full border-l border-background transition-opacity"
            style={{ width: `${r.applied_deduct}%`, background: SEV_COLORS[r.severity] ?? "#94a3b8", opacity: activeIndex == null || activeIndex === r.index ? 1 : 0.35 }}
          />
        ))}
        {coverageDeduct > 0 && (
          <span className="h-full border-l border-background" style={{ width: `${coverageDeduct}%`, background: "#7c3aed" }} />
        )}
      </div>

      <ul className="mt-4 divide-y divide-border/50 text-sm">
        {lost.map((r) => (
          <li
            key={r.index}
            {...pointProps(r)}
            className={`flex items-center justify-between gap-4 rounded-[10px] px-2 py-2 transition-colors ${activeIndex === r.index ? "bg-accent" : ""}`}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SEV_COLORS[r.severity] ?? "#94a3b8" }} />
              <span className="font-medium">{damageLabel(r.class_name)}</span>
              <span className="truncate text-xs text-muted-foreground">
                {r.size}, {Math.round(r.confidence * 100)}% sure
              </span>
            </span>
            <span className="font-semibold tabular-nums">−{fmt(r.applied_deduct)}</span>
          </li>
        ))}
        {coverageDeduct > 0 && (
          <li className="flex items-center justify-between gap-4 px-2 py-2">
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: "#7c3aed" }} />
              <span className="font-medium">Damaged area</span>
              <span className="truncate text-xs text-muted-foreground">{(coverage * 100).toFixed(1)}% of the photo</span>
            </span>
            <span className="font-semibold tabular-nums">−{fmt(coverageDeduct)}</span>
          </li>
        )}
        {cap != null && (
          <li className="px-2 py-2 text-xs text-muted-foreground">
            Limited to {fmt(cap)}: {breakdown?.cap_reason ?? "the worst defect limits the category"}.
          </li>
        )}
        <li className="flex items-center justify-between px-2 pt-3 font-semibold">
          <span>Road score</span>
          <span className="tabular-nums">{fmt(score)} / 100</span>
        </li>
      </ul>

      {/* the full working, for anyone who wants to check the maths */}
      <details className="group mt-3">
        <summary className="cursor-pointer select-none px-2 text-xs font-semibold text-primary">Show the formula</summary>
        <p className="mt-2 px-2 text-xs text-muted-foreground">
          Points lost per defect = 40 × type weight × size factor × (0.6 + 0.4 × confidence). The biggest loss counts fully,
          the next ×0.8, then ×0.64, and so on. Damaged area costs up to 35 more points (all of them at 20% of the photo).
          A high-severity defect caps the score at 59 (Poor), a medium one at 79 (Fair).{version ? ` (${version})` : ""}
        </p>
        <div className="mt-2 overflow-x-auto px-2">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Defect</th>
                <th className="py-1 pr-3 font-medium text-right">Weight</th>
                <th className="py-1 pr-3 font-medium text-right">Size ({"%"} of photo)</th>
                <th className="py-1 pr-3 font-medium text-right">Confidence</th>
                <th className="py-1 font-medium text-right">Points lost</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.index} className="border-t border-border/50">
                  <td className="py-1.5 pr-3">{damageLabel(r.class_name)}</td>
                  <td className="py-1.5 pr-3 text-right">{r.type_weight}</td>
                  <td className="py-1.5 pr-3 text-right">{r.size_factor} ({(r.affected_area_ratio * 100).toFixed(1)}%)</td>
                  <td className="py-1.5 pr-3 text-right">{Math.round(r.confidence * 100)}%</td>
                  <td className="py-1.5 text-right">{r.deduct} × {r.rank_weight} = {r.applied_deduct}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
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
  compact = false, // the Upload page shows the output image and the meter itself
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
      className="mt-10 rw-card rounded-[28px] p-6 text-card-foreground sm:p-8"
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
          <h2 id="report-heading" className="panel-title mt-3">
            {hasDetections
              ? `${detections.length} ${detections.length === 1 ? "detection" : "detections"} found`
              : "Analysis complete"}
          </h2>
          <p className={`mt-3 max-w-xl leading-relaxed text-muted-foreground ${compact ? "hidden" : ""}`}>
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
      <div className={`mt-8 grid gap-6 ${compact ? "" : "lg:grid-cols-[1.1fr_.9fr]"}`}>
        {compact ? null : <DetectionImage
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
        />}

        {/* the result page shows the photo, place and date at the top, so the facts are left out there */}
        <div className={compact ? "hidden" : "space-y-4"}>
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

          {/* ── road condition meter + severity counts ── */}
          {hasQualityData && !compact ? (
            <div className="rounded-[16px] border border-border/60 px-4 py-4 space-y-3">
              <p className="text-xs text-muted-foreground">Road condition</p>
              <ConditionMeter score={quality_score} category={quality_category} />
              {hasDetections && <SeverityRow severity_summary={severity_summary} />}
            </div>
          ) : null}

        {compact ? null : (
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
        )}
        </div>
        {compact ? (
          <DetectionList
            detections={detections}
            activeIndex={activeIndex}
            onActiveChange={setActiveIndex}
            heading="Detected damage"
            emptyText="Nothing in this image was flagged as road damage."
          />
        ) : null}
      </div>

      {/* ── recommendations: only what the service returned ── */}
      <div className="mt-8 rounded-[20px] border border-border/60 bg-muted/40 p-5">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          What to do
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

      {/* ── charts (not on the result page, which has the damage table instead) ── */}
      {!compact && hasDetections && (sevData.length > 0 || typeData.length > 0) ? (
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
