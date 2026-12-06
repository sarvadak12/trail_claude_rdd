/**
 * PerRoadCharts.jsx
 *
 * Charts and history list scoped to a single road_area.
 * Uses CSS-variable card colours so it works on both light and dark backgrounds.
 */
import React, { useMemo } from "react";
import { motion } from "framer-motion";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line,
  BarChart, Bar, Cell, LabelList,
} from "recharts";

const PALETTE = {
  pothole:            "#ef4444",
  longitudinal_crack: "#f97316",
  transverse_crack:   "#eab308",
  alligator_crack:    "#8b5cf6",
  other_corruption:   "#6b7280",
};

const AREA_COLOR = "#22c55e";   // green-500
const LINE_COLOR = "#16a34a";   // green-600

/* recharts axis tick — uses a neutral grey that reads on both themes */
const AXIS_TICK = { fill: "#6b7280", fontSize: 11 };
const GRID_STROKE = "rgba(128,128,128,0.15)";

/* ── tooltip style — dark panel regardless of page theme ──────────────────── */
const TT_STYLE = {
  background: "hsl(151 30% 12% / 0.95)",
  border: "1px solid rgba(255,255,255,0.12)",
  borderRadius: 10,
  fontSize: 12,
};
const TT_LABEL  = { color: "#d1fae5" };
const TT_ITEM   = { color: "#86efac" };

/* ── Shared panel card ─────────────────────────────────────────────────────── */
function Panel({ title, children, className = "" }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className={`rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground shadow-sm ${className}`}
    >
      {title && (
        <p className="text-xs font-semibold uppercase tracking-widest text-primary mb-4">
          {title}
        </p>
      )}
      {children}
    </motion.div>
  );
}

/* ── Reports-over-time area chart ─────────────────────────────────────────── */
function ReportsOverTimeChart({ timeSeries, height = 260 }) {
  if (!timeSeries?.length) return null;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={timeSeries} margin={{ top: 4, right: 16, left: -16, bottom: 0 }}>
        <defs>
          <linearGradient id="prGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor={AREA_COLOR} stopOpacity={0.3} />
            <stop offset="95%" stopColor={AREA_COLOR} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={TT_STYLE}
          labelStyle={TT_LABEL}
          itemStyle={{ color: AREA_COLOR }}
          formatter={(v) => [v, "Reports"]}
        />
        <Area
          type="monotone"
          dataKey="count"
          stroke={AREA_COLOR}
          fill="url(#prGrad)"
          strokeWidth={2}
          dot={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/* ── Quality-score line chart ─────────────────────────────────────────────── */
function QualityScoreChart({ qualityTimeline, height = 240 }) {
  if (!qualityTimeline?.length) return null;
  const scores = qualityTimeline.map((d) => d.score);
  const min = Math.max(0,   Math.min(...scores) - 5);
  const max = Math.min(100, Math.max(...scores) + 5);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={qualityTimeline} margin={{ top: 4, right: 16, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis domain={[min, max]} tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <Tooltip
          contentStyle={TT_STYLE}
          labelStyle={TT_LABEL}
          itemStyle={TT_ITEM}
          formatter={(v) => [`${v.toFixed(1)} / 100`, "Quality Score"]}
        />
        <Line
          type="monotone"
          dataKey="score"
          stroke={LINE_COLOR}
          strokeWidth={2}
          dot={{ r: 3, fill: LINE_COLOR }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ── Damage-type horizontal bar chart ─────────────────────────────────────── */
function DamageBreakdownChart({ byDamageType, height = 220 }) {
  if (!byDamageType?.length) return null;
  const data = [...byDamageType].sort((a, b) => b.count - a.count);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 40, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke={GRID_STROKE} horizontal={false} />
        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} />
        <YAxis
          type="category"
          dataKey="label"
          tick={{ ...AXIS_TICK, fontSize: 10 }}
          tickLine={false}
          axisLine={false}
          width={114}
        />
        <Tooltip
          contentStyle={TT_STYLE}
          cursor={{ fill: "rgba(128,128,128,0.08)" }}
          formatter={(v, _n, p) => [v, p.payload.label]}
        />
        <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={22}>
          {data.map((entry) => (
            <Cell key={entry.key} fill={PALETTE[entry.key] || "#6b7280"} />
          ))}
          <LabelList dataKey="count" position="right" style={{ fill: "#6b7280", fontSize: 11 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ── Recent-reports mini-list ─────────────────────────────────────────────── */
function RecentReportsList({ reports = [] }) {
  const recent = reports.slice().reverse().slice(0, 8);
  if (!recent.length) return null;
  return (
    <ul className="space-y-2 mt-1">
      {recent.map((r) => (
        <li
          key={r.id}
          className="flex items-center gap-3 rounded-xl border border-border/50 bg-muted/40 px-3 py-2.5 text-sm"
        >
          <span className={`flex-shrink-0 w-2 h-2 rounded-full ${
            r.qualityCategory === "Good"     ? "bg-green-500" :
            r.qualityCategory === "Fair"     ? "bg-yellow-500" :
            r.qualityCategory === "Poor"     ? "bg-orange-500" :
            r.qualityCategory === "Critical" ? "bg-red-500" :
            "bg-muted-foreground"
          }`} />
          <span className="flex-1 truncate text-foreground">
            {(typeof r.location === "object" ? r.location?.name : r.location) || r.roadAreaName || "Unknown location"}
          </span>
          {r.qualityScore != null && (
            <span className="flex-shrink-0 text-xs text-muted-foreground tabular-nums">
              {r.qualityScore.toFixed(0)}/100
            </span>
          )}
          <span className="flex-shrink-0 text-xs text-muted-foreground">
            {r.createdAt?.slice(0, 10)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ── Stat tiles ───────────────────────────────────────────────────────────── */
function StatTileSmall({ label, value, hint }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-border/60 bg-card px-4 py-3 shadow-sm">
      <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <span className="text-xl font-bold text-foreground tabular-nums">{value}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

/* ── Road header chip ─────────────────────────────────────────────────────── */
function TrendChip({ trend }) {
  if (!trend) return null;
  const map = {
    improving: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
    worsening: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  };
  const cls = map[trend] || "bg-muted text-muted-foreground";
  return (
    <span className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${cls}`}>
      {trend.charAt(0).toUpperCase() + trend.slice(1)}
    </span>
  );
}

/* ── Main export ──────────────────────────────────────────────────────────── */
/**
 * Props:
 *   data    — result from getPerRoadHistory()  (null while loading)
 *   loading — boolean
 *   period  — "daily"|"weekly"|"monthly"|"yearly"
 */
export default function PerRoadCharts({ data, loading }) {
  const avgScore = useMemo(() => {
    if (!data?.qualityTimeline?.length) return null;
    const vals = data.qualityTimeline.map((d) => d.score);
    return (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1);
  }, [data]);

  /* Loading skeleton */
  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        {[240, 200, 180].map((h, i) => (
          <div key={i} className="rounded-[28px] border border-border bg-muted" style={{ height: h }} />
        ))}
      </div>
    );
  }

  /* No data */
  if (!data || data.totalReports === 0) {
    return (
      <div className="rounded-[28px] border border-border bg-card p-10 text-center shadow-sm">
        <p className="text-4xl mb-3">🛣️</p>
        <p className="font-medium text-foreground">No reports for this road yet.</p>
        <p className="text-sm text-muted-foreground mt-1">
          Reports will appear here once data is collected.
        </p>
      </div>
    );
  }

  const ra        = data.roadArea;
  const roadLabel = [ra?.road_name, ra?.city].filter(Boolean).join(", ") || "Selected Road";

  return (
    <div className="space-y-4">
      {/* Road header */}
      <div className="rounded-[28px] border border-border bg-card px-5 py-4 shadow-sm flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold text-foreground flex-1 min-w-0 truncate">
          {roadLabel}
        </span>
        <TrendChip trend={ra?.trend_status} />
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatTileSmall label="Total Reports" value={data.totalReports} />
        <StatTileSmall
          label="Avg Quality"
          value={avgScore != null ? `${avgScore}/100` : "—"}
          hint={avgScore == null ? "No scored reports yet" : undefined}
        />
        <StatTileSmall
          label="Last Report"
          value={ra?.latest_observed_date?.slice(0, 10) ?? "—"}
        />
        <StatTileSmall
          label="Damage Types"
          value={data.byDamageType?.length ?? 0}
        />
      </div>

      {/* Reports over time */}
      {data.timeSeries?.length > 0 && (
        <Panel title="Reports over time">
          <ReportsOverTimeChart timeSeries={data.timeSeries} />
        </Panel>
      )}

      {/* Quality score trend — only when there are actual scores */}
      {data.qualityTimeline?.length > 0 ? (
        <Panel title="Quality score trend">
          <QualityScoreChart qualityTimeline={data.qualityTimeline} />
        </Panel>
      ) : (
        <Panel title="Quality score trend">
          <div className="flex items-center gap-3 py-4 px-2">
            <span className="text-2xl">📊</span>
            <div>
              <p className="font-medium text-foreground text-sm">
                No quality scores recorded yet
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Quality scores are set when the AI model assigns a road health rating.
              </p>
            </div>
          </div>
        </Panel>
      )}

      {/* Damage breakdown */}
      {data.byDamageType?.length > 0 && (
        <Panel title="Damage breakdown">
          <DamageBreakdownChart byDamageType={data.byDamageType} />
        </Panel>
      )}

      {/* Recent reports */}
      {data.reportsList?.length > 0 && (
        <Panel
          title={`Recent reports (${Math.min(8, data.reportsList.length)} of ${data.reportsList.length})`}
        >
          <RecentReportsList reports={data.reportsList} />
        </Panel>
      )}
    </div>
  );
}
