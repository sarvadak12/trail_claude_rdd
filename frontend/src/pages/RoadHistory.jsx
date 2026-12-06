import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Search } from "lucide-react";
import { motion } from "framer-motion";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import PageHero from "@/components/roadwatch/PageHero";
import ReportCard from "@/components/roadwatch/ReportCard";
import Reveal from "@/components/roadwatch/Reveal";
import StateBlock from "@/components/roadwatch/StateBlock";
import GlassSelect from "@/components/roadwatch/GlassSelect";
import { HistoryChartsSection } from "@/components/roadwatch/HistoryCharts";
import useApi from "@/hooks/useApi";
import { getRoadHistory, getHistoryAnalytics, getRoadsWithReports } from "@/services/api";
import { DAMAGE_TYPES, DETERIORATION_PERIODS, formatNumber, statusMeta } from "@/lib/roadwatch";

const STATUSES = ["new", "pending", "in_progress", "resolved", "rejected"];

const SEARCH_CLS =
  "rounded-full border border-white/20 bg-white/10 backdrop-blur-sm px-5 py-3 text-sm text-white placeholder:text-white/60 outline-none focus:border-white/50 transition-colors w-full";

const DAMAGE_OPTIONS = DAMAGE_TYPES.map((t) => ({ value: t.value, label: t.label }));
const STATUS_OPTIONS = STATUSES.map((v) => ({
  value: v,
  label: statusMeta(v)?.label ?? v,
}));

export default function RoadHistory() {
  const [damageType, setDamageType] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(12);
  const [period, setPeriod] = useState("monthly");
  const [roadAreaId, setRoadAreaId] = useState("");

  /* ── Road selector options ── */
  const { data: roadsData } = useApi(() => getRoadsWithReports(), []);
  const roadOptions = useMemo(
    () => (roadsData ?? []).map((r) => ({ value: r.id, label: r.label })),
    [roadsData]
  );

  /* ── Records list ── */
  const { status, data, error, reload } = useApi(
    () => getRoadHistory({
      damage_type: damageType,
      status: statusFilter,
      ...(roadAreaId ? { road_area_id: roadAreaId } : {}),
    }),
    [damageType, statusFilter, roadAreaId]
  );

  /* ── Analytics for charts ── */
  const {
    status: analyticsStatus,
    data: analyticsData,
    reload: reloadAnalytics,
  } = useApi(
    () => getHistoryAnalytics({
      period,
      damage_type: damageType,
      status: statusFilter,
      ...(roadAreaId ? { road_area_id: roadAreaId } : {}),
    }),
    [period, damageType, statusFilter, roadAreaId]
  );

  useEffect(() => setVisible(12), [damageType, statusFilter, search, roadAreaId]);

  const records = useMemo(() => {
    const all = data || [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((r) =>
      [r.location?.name, r.location?.address, r.description, r.title]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [data, search]);

  const handleRefresh = () => {
    reload();
    reloadAnalytics();
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />

      <PageHero
        label="Road history"
        title="What has already been reported."
        description="Past reports and detections, straight from your RoadWatch records."
        withCars
      >
        {/* Filter controls — row 1 */}
        <div className="grid gap-3 lg:grid-cols-[1.4fr_.9fr_.9fr_.9fr_auto]">
          {/* Search */}
          <label className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-5 h-4 w-4 text-white/50"
              aria-hidden="true"
            />
            <input
              aria-label="Search history"
              placeholder="Search by road, location or description"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${SEARCH_CLS} pl-12 pr-5`}
            />
          </label>

          {/* Damage type — glass dropdown */}
          <GlassSelect
            aria-label="Filter by damage type"
            value={damageType}
            onChange={setDamageType}
            options={DAMAGE_OPTIONS}
            placeholder="All damage types"
          />

          {/* Status — glass dropdown */}
          <GlassSelect
            aria-label="Filter by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={STATUS_OPTIONS}
            placeholder="All statuses"
          />

          {/* Period — glass dropdown (for charts) */}
          <GlassSelect
            aria-label="Chart time period"
            value={period}
            onChange={setPeriod}
            options={DETERIORATION_PERIODS}
            placeholder="Monthly"
          />

          {/* Refresh */}
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                status === "loading" || analyticsStatus === "loading" ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        {/* Filter controls — row 2: road selector */}
        {roadOptions.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <div className="min-w-[260px] max-w-xs">
              <GlassSelect
                aria-label="Filter by road"
                value={roadAreaId}
                onChange={setRoadAreaId}
                options={roadOptions}
                placeholder="All roads"
              />
            </div>
            {roadAreaId && (
              <button
                type="button"
                onClick={() => setRoadAreaId("")}
                className="text-xs text-white/55 hover:text-white transition-colors underline underline-offset-2"
              >
                Clear road filter
              </button>
            )}
            <span className="text-xs text-white/40">
              {roadOptions.length} road{roadOptions.length !== 1 ? "s" : ""} identified
            </span>
          </div>
        )}

        <motion.p
          className="mt-5 text-sm text-white/55"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
        >
          {status === "loading" && !records.length
            ? "Loading history…"
            : `${formatNumber(records.length)} records`}
        </motion.p>
      </PageHero>

      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px] lg:pb-32">
        <div className="mx-auto w-full max-w-7xl space-y-14">

          {/* ── Analytics charts section ── */}
          <section>
            <motion.h2
              className="mb-6 text-xl font-semibold tracking-tight"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
            >
              Historical analytics
            </motion.h2>
            <HistoryChartsSection
              analytics={analyticsData}
              period={period}
              loading={analyticsStatus === "loading"}
            />
          </section>

          {/* ── Report cards grid ── */}
          <section>
            <motion.h2
              className="mb-6 text-xl font-semibold tracking-tight"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.05 }}
            >
              Report records
            </motion.h2>

            {status === "success" && records.length ? (
              <>
                <Reveal className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {records.slice(0, visible).map((record, index) => (
                    <ReportCard key={record.id || index} report={record} index={index % 12} />
                  ))}
                </Reveal>
                {visible < records.length && (
                  <div className="mt-10 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisible((v) => v + 12)}
                      className="rounded-full border border-primary/40 px-7 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
                    >
                      Load more history
                    </button>
                  </div>
                )}
              </>
            ) : (
              <StateBlock
                status={status}
                error={error}
                onRetry={reload}
                emptyTitle="No road history yet."
                emptyText="Reports and detections appear here once your RoadWatch data returns records."
              />
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
