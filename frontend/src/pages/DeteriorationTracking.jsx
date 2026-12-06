import { useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, FileText,
  Gauge, Info, RefreshCw, TriangleAlert,
} from "lucide-react";
import { motion } from "framer-motion";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import PageHero from "@/components/roadwatch/PageHero";
import StateBlock from "@/components/roadwatch/StateBlock";
import StatTile from "@/components/roadwatch/StatTile";
import TrendChart from "@/components/roadwatch/TrendChart";
import GlassSelect from "@/components/roadwatch/GlassSelect";
import PerRoadCharts from "@/components/roadwatch/PerRoadCharts";
import {
  ScoreVolumeChart,
  CumulativeChart,
  DonutChart,
  DamageRadar,
} from "@/components/roadwatch/DeteriorationCharts";
import useApi from "@/hooks/useApi";
import { getDeteriorationData, getRoadsWithReports, getPerRoadHistory } from "@/services/api";
import { DETERIORATION_PERIODS } from "@/lib/roadwatch";

const ease = [0.22, 1, 0.36, 1];

/* ── Card panel — uses theme tokens, works in both light and dark ─────────── */
function Panel({ title, subtitle, delay = 0, className = "", children }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.55, delay, ease }}
      className={`rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground shadow-sm transition-shadow hover:shadow-md ${className}`}
    >
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {subtitle ? <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p> : null}
      <div className="mt-5">{children}</div>
    </motion.section>
  );
}

/** Info notice — theme-aware */
function ScoreNote() {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-secondary/40 bg-secondary/10 px-5 py-4 text-sm text-secondary-foreground">
      <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-secondary" aria-hidden="true" />
      <p>
        Quality scores are calculated when a road image is analysed and saved. Reports without a
        score are counted in volume charts but are not included in the score trend. Save analysed
        images to build a fuller picture over time.
      </p>
    </div>
  );
}

/* ── Hero controls: tab switcher + period buttons (dark background) ────────── */
function HeroControls({ activeTab, onTabChange, period, onPeriodChange }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center">
      {/* Overall / Per Road tabs */}
      <div className="flex gap-1 rounded-full border border-white/25 bg-white/10 p-1 backdrop-blur-sm w-fit">
        {[
          { value: "overall",  label: "Overall" },
          { value: "per-road", label: "Per Road" },
        ].map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => onTabChange(value)}
            aria-pressed={activeTab === value}
            className={`rounded-full px-5 py-2 text-sm font-semibold transition-all ${
              activeTab === value
                ? "bg-secondary text-secondary-foreground shadow"
                : "text-white/75 hover:text-white hover:bg-white/10"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Period buttons — only meaningful for Overall tab but shown always */}
      <div className="flex flex-wrap gap-2">
        {DETERIORATION_PERIODS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={period === value}
            onClick={() => onPeriodChange(value)}
            className={`rounded-full px-5 py-2.5 text-sm font-semibold transition-all ${
              period === value
                ? "bg-secondary text-secondary-foreground shadow-lg"
                : "border border-white/25 bg-white/10 text-white backdrop-blur-sm hover:bg-white/20"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── Overall tab ──────────────────────────────────────────────────────────── */
function OverallTab({ period }) {
  const { status, data, error, reload } = useApi(() => getDeteriorationData(period), [period]);

  const series     = data?.series       || [];
  const damage     = data?.byDamageType || [];
  const categories = data?.byCategory   || [];

  const scoredBuckets = series.filter((s) => s.value > 0);
  const hasScores     = scoredBuckets.length > 0;

  const stats = useMemo(() => {
    const total     = series.reduce((a, s) => a + s.count, 0);
    const withScore = series.filter((s) => s.value > 0);
    const avg =
      withScore.length
        ? Math.round(
            withScore.reduce((a, s) => a + s.value * s.count, 0) /
              withScore.reduce((a, s) => a + s.count, 0)
          )
        : null;
    const last  = withScore[withScore.length - 1];
    const prev  = withScore[withScore.length - 2];
    const delta = last && prev ? last.value - prev.value : null;
    let run = 0;
    const cumulative = series.map((s) => ({ label: s.label, total: (run += s.count) }));
    return { total, avg, last, delta, cumulative, worst: damage[0] };
  }, [series, damage]);

  const hasContent = status === "success" && series.length > 0;

  return (
    <>
      {/* Refresh button */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground shadow-sm transition-colors hover:bg-muted"
        >
          <RefreshCw
            className={`h-4 w-4 ${status === "loading" ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {hasContent ? (
        <>
          {/* Stat tiles */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total reports",     value: stats.total,                          icon: FileText,      hint: "In all periods shown" },
              { label: "Avg quality score", value: hasScores ? stats.avg : "—",          icon: Gauge,         hint: hasScores ? "Out of 100, weighted by reports" : "No scored reports yet" },
              { label: "Latest score",      value: hasScores ? stats.last?.value : "—",  icon: Activity,      hint: hasScores ? stats.last?.label : "Analyse a road image to generate scores" },
              { label: "Worst damage type", value: stats.worst?.count,                   icon: TriangleAlert, hint: stats.worst?.label || "No detections yet" },
            ].map((t, i) => (
              <motion.div
                key={t.label}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08 * i, duration: 0.5, ease }}
              >
                <StatTile label={t.label} value={t.value} icon={t.icon} hint={t.hint} />
              </motion.div>
            ))}
          </div>

          {/* Quality delta banner */}
          {stats.delta !== null && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`flex items-center gap-3 rounded-2xl border px-5 py-4 text-sm ${
                stats.delta >= 0
                  ? "border-primary/30 bg-primary/5 text-primary"
                  : "border-destructive/30 bg-destructive/5 text-destructive"
              }`}
            >
              {stats.delta >= 0
                ? <ArrowUpRight className="h-5 w-5" />
                : <ArrowDownRight className="h-5 w-5" />}
              Road quality {stats.delta >= 0 ? "improved" : "dropped"} by{" "}
              {Math.abs(stats.delta)} points compared with the previous scored period.
            </motion.div>
          )}

          {!hasScores && <ScoreNote />}

          {/* Quality score vs volume */}
          <Panel
            title="Quality score vs. report volume"
            subtitle={
              hasScores
                ? "Area = average quality score · bars = number of reports"
                : "Bars = number of reports · quality score area appears once images are analysed"
            }
          >
            <ScoreVolumeChart data={series} />
          </Panel>

          {/* Donuts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Damage types (pie chart)" subtitle="Share of detections by type" delay={0.05}>
              {damage.length ? (
                <DonutChart data={damage} />
              ) : (
                <p className="py-16 text-center text-sm text-muted-foreground">
                  No damage detections recorded yet.
                </p>
              )}
            </Panel>
            <Panel title="Road quality categories" subtitle="How reports were rated by the AI model" delay={0.1}>
              {categories.length ? (
                <DonutChart data={categories} />
              ) : (
                <p className="py-16 text-center text-sm text-muted-foreground">
                  No quality categories recorded yet.
                </p>
              )}
            </Panel>
          </div>

          {/* Cumulative + radar */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Cumulative reports" subtitle="Running total over time" delay={0.05}>
              <CumulativeChart data={stats.cumulative} />
            </Panel>
            {damage.length >= 3 ? (
              <Panel title="Damage profile (radar)" subtitle="Which damage type dominates" delay={0.1}>
                <DamageRadar data={damage} />
              </Panel>
            ) : (
              <Panel title="Damage types (bar)" subtitle="Detections per type" delay={0.1}>
                <TrendChart
                  data={damage.map((d) => ({ label: d.label, value: d.count }))}
                  kind="bar"
                  height={260}
                />
              </Panel>
            )}
          </div>

          {damage.length >= 3 && (
            <Panel title="Damage types (bar)" subtitle="Detections per type" delay={0.05}>
              <TrendChart
                data={damage.map((d) => ({ label: d.label, value: d.count }))}
                kind="bar"
                height={240}
              />
            </Panel>
          )}
        </>
      ) : (
        <StateBlock
          status={status}
          error={error}
          onRetry={reload}
          emptyTitle={`No ${period} data has been returned yet.`}
          emptyText="Charts are drawn from your saved road reports — analyse and save a road image to see them."
        />
      )}
    </>
  );
}

/* ── Per-road tab ─────────────────────────────────────────────────────────── */
function PerRoadTab({ period }) {
  const [selectedRoadId, setSelectedRoadId] = useState(null);

  const { status: roadsStatus, data: roadsData } = useApi(() => getRoadsWithReports(), []);

  const roads       = roadsData ?? [];
  const roadOptions = roads.map((r) => ({ value: r.id, label: r.label }));

  const { status: histStatus, data: histData } = useApi(
    () => (selectedRoadId ? getPerRoadHistory(selectedRoadId, period) : Promise.resolve(null)),
    [selectedRoadId, period]
  );

  const loading = histStatus === "loading" && Boolean(selectedRoadId);

  return (
    <div className="space-y-5">
      {/* Road selector row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-[260px] max-w-sm">
          <select
            aria-label="Select road"
            value={selectedRoadId || ""}
            onChange={(e) => setSelectedRoadId(e.target.value || null)}
            className="w-full rounded-full border border-border bg-card px-5 py-2.5 text-sm text-foreground shadow-sm outline-none focus:border-primary transition-colors appearance-none cursor-pointer"
            disabled={roadsStatus === "loading" || roads.length === 0}
          >
            <option value="">
              {roadsStatus === "loading"
                ? "Loading roads…"
                : roads.length === 0
                ? "No roads with reports yet"
                : "Select a road…"}
            </option>
            {roadOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        {roads.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {roads.length} road{roads.length !== 1 ? "s" : ""} identified
          </span>
        )}
        {selectedRoadId && (
          <button
            type="button"
            onClick={() => setSelectedRoadId(null)}
            className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors"
          >
            Clear
          </button>
        )}
      </div>

      {/* Empty prompt when no road selected */}
      {!selectedRoadId && (
        <div className="rounded-[28px] border border-border bg-card p-10 text-center shadow-sm">
          <p className="text-4xl mb-3">🗺️</p>
          <p className="text-foreground font-medium">
            {roads.length === 0 && roadsStatus !== "loading"
              ? "No roads have been identified yet."
              : "Select a road above to see its history."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {roads.length === 0 && roadsStatus !== "loading"
              ? "Save road reports with GPS coordinates to build per-road tracking."
              : "Each road's charts update automatically as new reports are submitted."}
          </p>
        </div>
      )}

      {/* Charts for selected road */}
      {selectedRoadId && (
        <PerRoadCharts data={histData} loading={loading} period={period} />
      )}
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────────────── */
export default function DeteriorationTracking() {
  const [period,    setPeriod]    = useState("monthly");
  const [activeTab, setActiveTab] = useState("overall");

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />

      <PageHero
        label="Deterioration tracking"
        title="See how road conditions change."
        description="Road quality scores, report volume and damage mix — grouped by day, week, month or year."
        withCars
      >
        {/* All hero controls live here — always on the dark background */}
        <HeroControls
          activeTab={activeTab}
          onTabChange={setActiveTab}
          period={period}
          onPeriodChange={setPeriod}
        />
      </PageHero>

      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px] lg:pb-32">
        <div className="mx-auto w-full max-w-7xl space-y-6">
          {activeTab === "overall" ? (
            <OverallTab period={period} />
          ) : (
            <PerRoadTab period={period} />
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
