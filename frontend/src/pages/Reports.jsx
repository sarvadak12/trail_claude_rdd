import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import RoadPulseLine from "@/components/roadwatch/RoadPulseLine";
import CommunityReportCard, { communityState } from "@/components/roadwatch/CommunityReportCard";
import StateBlock from "@/components/roadwatch/StateBlock";
import GlassSelect from "@/components/roadwatch/GlassSelect";
import useApi from "@/hooks/useApi";
import { getRoadReports } from "@/services/api";
import { DAMAGE_TYPES, formatNumber } from "@/lib/roadwatch";

const PAGE_SIZE = 12;
const SORT_OPTIONS = [
  { value: "-created_at",        label: "Newest first" },
  { value: "-votes",             label: "Most confirmed" },
  { value: "road_quality_score", label: "Worst condition" },
  { value: "created_at",         label: "Oldest first" },
];
const SORT_TABS = SORT_OPTIONS.slice(0, 3);
// These map to quality_category values stored in road_reports
const QUALITY_FILTERS = [
  { value: "Good",     label: "Good" },
  { value: "Fair",     label: "Fair" },
  { value: "Poor",     label: "Poor" },
  { value: "Critical", label: "Critical" },
];
const SELECT =
  "rounded-full border border-white/20 bg-white/10 backdrop-blur-sm px-5 py-3 text-sm text-white placeholder:text-white/60 outline-none focus:border-white/50 transition-colors";

/* ── animated road-dash line (pure CSS, no video needed as accent) ── */
function RoadAccent() {
  const reduce = useReducedMotion();
  return (
    <div className="absolute bottom-0 left-0 right-0 h-[3px] overflow-hidden" aria-hidden="true">
      <div
        className="h-full w-full"
        style={{
          background:
            "repeating-linear-gradient(90deg, hsl(var(--secondary)) 0px, hsl(var(--secondary)) 32px, transparent 32px, transparent 56px)",
          animation: reduce ? "none" : "dashSlide 1.6s linear infinite",
        }}
      />
      <style>{`@keyframes dashSlide { from { transform: translateX(0); } to { transform: translateX(-56px); } }`}</style>
    </div>
  );
}

/* ── hero with video background ── */
function ReportsHero({
  search, setSearch,
  damageType, setDamageType,
  statusFilter, setStatusFilter,
  sort, setSort,
  changeFilter,
  total, status,
  recordsLength,
}) {
  const reduce   = useReducedMotion();
  const videoRef = useRef(null);
  const [videoErr, setVideoErr] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().catch(() => setVideoErr(true));
  }, []);

  return (
    <div className="relative overflow-hidden bg-primary" style={{ minHeight: 420 }}>

      {/* video / fallback */}
      {!videoErr ? (
        <motion.video
          ref={videoRef}
          src="/reports-bg.mp4"
          autoPlay muted loop playsInline
          onError={() => setVideoErr(true)}
          className="absolute inset-0 h-full w-full object-cover"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 1.4 }}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(135deg, hsl(151 32% 14%) 0%, hsl(151 32% 22%) 55%, hsl(49 62% 28%) 100%)",
          }}
          aria-hidden="true"
        />
      )}

      {/* gradient overlay — top-to-bottom dark gradient for text legibility */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,28,18,.78) 0%, rgba(10,28,18,.55) 45%, rgba(10,28,18,.82) 100%)",
        }}
        aria-hidden="true"
      />

      {/* moving road-dash accent at the bottom */}
      <RoadAccent />

      {/* content */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-14 pt-36 sm:px-8 lg:px-[60px] lg:pt-44">

        {/* label */}
        <motion.div
          className="flex items-center gap-3 text-secondary"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <RoadPulseLine />
          <p className="text-sm font-semibold">Road reports</p>
        </motion.div>

        {/* heading */}
        <motion.h1
          className="mt-5 max-w-3xl text-4xl font-medium leading-[1.04] tracking-[-.04em] text-white sm:text-5xl lg:text-6xl"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
        >
          Every road report in one place.
        </motion.h1>

        {/* description */}
        <motion.p
          className="mt-4 max-w-2xl text-base leading-relaxed text-white/70"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          Search, filter and sort the reports your RoadWatch data holds.
        </motion.p>

        {/* filters */}
        <motion.div
          className="mt-9 grid gap-3 lg:grid-cols-[1.4fr_.8fr_.8fr_.8fr]"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* search */}
          <label className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-5 h-4 w-4 text-white/50"
              aria-hidden="true"
            />
            <input
              aria-label="Search reports"
              placeholder="Search by road, location or description"
              value={search}
              onChange={(e) => changeFilter(setSearch)(e.target.value)}
              className={`${SELECT} w-full pl-12 pr-5`}
            />
          </label>

          <GlassSelect
            glass
            triggerClassName={`${SELECT} text-left`}
            aria-label="Filter by damage type"
            value={damageType}
            onChange={changeFilter(setDamageType)}
            placeholder="All damage types"
            options={DAMAGE_TYPES.map((t) => ({ value: t.value, label: t.label }))}
          />

          <GlassSelect
            glass
            triggerClassName={`${SELECT} text-left`}
            aria-label="Filter by road condition"
            value={statusFilter}
            onChange={changeFilter(setStatusFilter)}
            placeholder="All conditions"
            options={QUALITY_FILTERS}
          />

          <GlassSelect
            glass
            triggerClassName={`${SELECT} text-left`}
            aria-label="Sort reports"
            value={sort === "-created_at" ? "" : sort}
            onChange={(v) => changeFilter(setSort)(v || "-created_at")}
            placeholder="Newest first"
            options={SORT_OPTIONS.filter((o) => o.value !== "-created_at")}
          />
        </motion.div>

        {/* report count */}
        <motion.p
          className="mt-5 text-sm text-white/55"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
        >
          {status === "loading" && !recordsLength
            ? "Loading reports…"
            : total !== null
              ? `${formatNumber(total)} reports`
              : `${recordsLength} shown`}
        </motion.p>
      </div>
    </div>
  );
}

/* ── page ── */
export default function Reports() {
  const [search,       setSearch]       = useState("");
  const [debounced,    setDebounced]    = useState("");
  const [damageType,   setDamageType]   = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort,         setSort]         = useState("-created_at");
  const [page,         setPage]         = useState(1);
  const [records,      setRecords]      = useState([]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 350);
    return () => window.clearTimeout(t);
  }, [search]);

  const { status, data, error, reload } = useApi(
    () => getRoadReports({ search: debounced, damage_type: damageType, qualityCategory: statusFilter, sort, page, limit: PAGE_SIZE }),
    [debounced, damageType, statusFilter, sort, page]
  );

  useEffect(() => {
    if (status !== "success" || !data) return;
    setRecords((prev) => (page === 1 ? data.items : [...prev, ...data.items]));
  }, [status, data, page]);

  const changeFilter = (setter) => (value) => {
    setter(value);
    setPage(1);
    setRecords([]);
  };

  const canLoadMore = status === "success" && data && data.items.length >= PAGE_SIZE && data.hasMore !== false;
  const [voteStates, setVoteStates] = useState({});
  const states = records.map((r) => voteStates[r.id] ?? communityState(r.votes));
  const verifiedCount = states.filter((x) => x === "verified").length;
  const disputedCount = states.filter((x) => x === "disputed").length;
  const onVoted = (id, votes) => setVoteStates((m) => ({ ...m, [id]: communityState(votes) }));
  const total = typeof data?.total === "number" ? data.total : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />

      {/* ── video hero + filters ── */}
      <ReportsHero
        search={search}             setSearch={setSearch}
        damageType={damageType}     setDamageType={setDamageType}
        statusFilter={statusFilter} setStatusFilter={setStatusFilter}
        sort={sort}                 setSort={setSort}
        changeFilter={changeFilter}
        total={total}
        status={status}
        recordsLength={records.length}
      />

      {/* ── report grid ── */}
      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px] lg:pb-32">
        <div className="mx-auto w-full max-w-7xl">
          {/* community header */}
          <div className="flex flex-wrap items-end justify-between gap-6 pb-5 pt-4">
            <div>
              <h2 className="panel-title font-semibold">Public reports</h2>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                Road damage reported by people, checked by people. Confirm what you see on your route.
              </p>
            </div>
            <div className="grid w-full grid-cols-3 gap-2.5 sm:w-auto">
              {[
                [total ?? records.length, "reports so far"],
                [verifiedCount, "community verified"],
                [disputedCount, "disputed"],
              ].map(([n, label]) => (
                <div key={label} className="rounded-2xl border border-border bg-card px-4 py-2.5 sm:min-w-[118px]">
                  <b className="block text-[22px] tracking-tight">{formatNumber(n)}</b>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="mb-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Sort reports">
            {SORT_TABS.map((t) => (
              <button key={t.value} type="button" role="tab" aria-selected={sort === t.value}
                onClick={() => sort !== t.value && changeFilter(setSort)(t.value)}
                className={`rounded-full border px-4 py-2 text-[13px] font-semibold transition-colors ${
                  sort === t.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-primary/5"}`}>
                {t.label}
              </button>
            ))}
          </div>

          {records.length ? (
            <>
              <div className="grid gap-[18px] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {records.map((report, i) => (
                  <CommunityReportCard key={report.id || i} report={report} index={i} onVoted={onVoted} />
                ))}
              </div>

              {canLoadMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={status === "loading"}
                    className="rounded-full border border-primary/40 px-7 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50"
                  >
                    {status === "loading" ? "Loading…" : "Load more reports"}
                  </button>
                </div>
              )}

              {status === "error" && (
                <p className="mt-8 text-sm text-destructive">
                  {error?.message}{" "}
                  <button type="button" onClick={reload} className="font-semibold underline">
                    Retry
                  </button>
                </p>
              )}
            </>
          ) : (
            <StateBlock
              status={status}
              error={error}
              onRetry={reload}
              emptyTitle="No road reports match these filters."
              emptyText="Try a different damage type, status or search term — or report a road to create the first record."
            />
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
