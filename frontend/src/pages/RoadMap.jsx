import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { divIcon } from "leaflet";
import "leaflet/dist/leaflet.css";
import { animate, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, CalendarClock, MapPin, MapPinned, RefreshCw, Search } from "lucide-react";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import RoadPulseLine from "@/components/roadwatch/RoadPulseLine";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getRoadLocations } from "@/services/api";
import { damageLabel, formatDate, formatNumber, toDate } from "@/lib/roadwatch";

/* ───────────────────────── constants & helpers ───────────────────────── */

const REFRESH_MS = 45000;
const RADAR_PERIOD = 4; // seconds per sweep
const MAX_BLIPS = 40;

// Road-quality tones (quality_category from road_reports)
const TONES = {
  good: { label: "Good", color: "#3f9b6a" },
  fair: { label: "Fair", color: "#86ad3c" },
  poor: { label: "Poor", color: "#e0952a" },
  critical: { label: "Critical", color: "#d64545" },
  unknown: { label: "Unrated", color: "#4d6b5c" },
};
const FILTERS = ["all", "good", "fair", "poor", "critical"];

function toneKey(location) {
  let key = String(location?.latestStatus || "").trim().toLowerCase();
  if (key === "better") key = "fair"; // label used before scoring v2
  return TONES[key] ? key : "unknown";
}

function damageOf(location) {
  if (!location?.damageType) return null;
  const label = damageLabel(location.damageType);
  // raw model codes like "D44_other_corruption" -> "Other corruption"
  if (/^[A-Za-z]\d+_/.test(label)) {
    const clean = label.replace(/^[A-Za-z]\d+_/, "").replace(/_/g, " ").trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : label;
  }
  return label;
}

function timeAgo(value) {
  const date = toDate(value);
  if (!date) return null;
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return null;
}

/* Leaflet icons are cached per tone so a refresh never re-creates (and re-animates) existing markers. */
const iconCache = {};
function markerIcon(key) {
  if (!iconCache[key]) {
    const alert = key === "poor" || key === "critical";
    iconCache[key] = divIcon({
      className: "",
      html: `<span class="rm-pin ${alert ? "rm-pin-alert" : ""}" style="--c:${TONES[key].color}"><span class="rm-pin-ring"></span><span class="rm-pin-dot"></span></span>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -16],
    });
  }
  return iconCache[key];
}
// Softer ring shown on the pin while its row in the list is pointed at.
const hoverIcon = divIcon({
  className: "",
  html: `<span class="rm-hover"></span>`,
  iconSize: [48, 48],
  iconAnchor: [24, 24],
});
const selectedIcon = divIcon({
  className: "",
  html: `<span class="rm-sel"><span></span><span></span></span>`,
  iconSize: [72, 72],
  iconAnchor: [36, 36],
});

/* ───────────────────────── small UI pieces ───────────────────────── */

function CountUp({ value, className = "" }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(0);

  useEffect(() => {
    if (reduce) {
      setShown(value);
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration: 1.1,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setShown(Math.round(latest)),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);

  return <span className={className}>{formatNumber(shown) ?? shown}</span>;
}

function QualityPill({ tone, onDark = false }) {
  const t = TONES[tone];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none"
      style={{ background: `${t.color}${onDark ? "33" : "1f"}`, color: onDark ? "#fff" : t.color }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.color }} />
      {t.label}
    </span>
  );
}

function RoadAccent() {
  const reduce = useReducedMotion();
  return (
    <div className="absolute bottom-0 left-0 right-0 h-[3px] overflow-hidden" aria-hidden="true">
      <div
        className="h-full w-full"
        style={{
          background:
            "repeating-linear-gradient(90deg, hsl(var(--secondary)) 0px, hsl(var(--secondary)) 32px, transparent 32px, transparent 56px)",
          animation: reduce ? "none" : "rmDash 1.6s linear infinite",
        }}
      />
    </div>
  );
}

/* Live radar: blips are real report locations, positioned by their coordinates. Each blip flashes as the sweep passes. */
function Radar({ locations }) {
  const reduce = useReducedMotion();

  const blips = useMemo(() => {
    const pts = locations.filter((l) => typeof l.lat === "number" && typeof l.lng === "number").slice(0, MAX_BLIPS);
    if (!pts.length) return [];
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const span = Math.max(maxLat - minLat, maxLng - minLng, 0.002);
    const midLat = (minLat + maxLat) / 2;
    const midLng = (minLng + maxLng) / 2;
    return pts.map((p) => {
      const dx = ((p.lng - midLng) / span) * 0.84; // -0.42 … 0.42 of the radar width
      const dy = ((midLat - p.lat) / span) * 0.84;
      const angle = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      return {
        id: p.id,
        left: 50 + dx * 100,
        top: 50 + dy * 100,
        tone: toneKey(p),
        delay: (angle / 360) * RADAR_PERIOD,
      };
    });
  }, [locations]);

  return (
    <div className="rm-radar relative mx-auto h-[220px] w-[220px] shrink-0 sm:h-[250px] sm:w-[250px]" aria-hidden="true">
      <div className="absolute inset-0 rounded-full border border-white/25 bg-[rgba(10,28,18,.55)] shadow-[0_0_60px_rgba(223,214,150,.18)] backdrop-blur-sm" />
      {[0.33, 0.66].map((s) => (
        <div
          key={s}
          className="absolute rounded-full border border-white/15"
          style={{ inset: `${((1 - s) / 2) * 100}%` }}
        />
      ))}
      <div className="absolute left-1/2 top-0 h-full w-px bg-white/15" />
      <div className="absolute left-0 top-1/2 h-px w-full bg-white/15" />

      {/* sweep */}
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: "conic-gradient(from 0deg, rgba(223,214,150,0) 0deg, rgba(223,214,150,0) 250deg, rgba(223,214,150,.5) 360deg)",
          animation: reduce ? "none" : `rmSweep ${RADAR_PERIOD}s linear infinite`,
        }}
      />

      {blips.map((b) => (
        <span
          key={b.id}
          className="rm-blip absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            left: `${b.left}%`,
            top: `${b.top}%`,
            background: TONES[b.tone].color,
            boxShadow: `0 0 10px ${TONES[b.tone].color}`,
            animationDelay: `${b.delay}s`,
            animation: reduce ? "none" : undefined,
          }}
        />
      ))}

      <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
    </div>
  );
}

function Stat({ icon: Icon, label, children }) {
  return (
    <div className="rm-stat rounded-[20px] border border-white/15 bg-white/10 px-5 py-4 backdrop-blur-md">
      <div className="rm-stat-label flex items-center gap-2 text-xs font-medium text-white/65">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </div>
      <div className="mt-1.5 text-2xl font-medium tracking-[-.02em] text-white sm:text-3xl">{children}</div>
    </div>
  );
}


/* ───────────────────────── hero (same video as Reports) ───────────────────────── */

function MapHero({ locations, mappableCount, attention, latest, refreshing, onRefresh, updatedAgo }) {
  const reduce = useReducedMotion();
  const videoRef = useRef(null);
  const [videoErr, setVideoErr] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().catch(() => setVideoErr(true));
  }, []);

  const ease = [0.22, 1, 0.36, 1];

  return (
    <div className="relative overflow-hidden bg-primary" style={{ minHeight: 440 }}>
      {!videoErr ? (
        <motion.video
          ref={videoRef}
          src="/RoadMap-bg.mp4"
          autoPlay
          muted
          loop
          playsInline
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
          style={{ background: "linear-gradient(135deg, hsl(151 32% 14%) 0%, hsl(151 32% 22%) 55%, hsl(49 62% 28%) 100%)" }}
          aria-hidden="true"
        />
      )}
      <div
        className="absolute inset-0"
        style={{ background: "linear-gradient(180deg, rgba(10,28,18,.78) 0%, rgba(10,28,18,.55) 45%, rgba(10,28,18,.85) 100%)" }}
        aria-hidden="true"
      />
      <RoadAccent />

      <div className="rm-hero-grid relative z-10 mx-auto grid w-full max-w-7xl items-center gap-10 px-5 pb-14 pt-36 sm:px-8 lg:grid-cols-[1fr_auto] lg:px-[60px] lg:pt-44">
        <div>
          <motion.div
            className="flex items-center gap-3 text-secondary"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease }}
          >
            <RoadPulseLine />
            <p className="text-sm font-semibold">Road map</p>
          </motion.div>

          <motion.h1
            className="mt-5 max-w-3xl text-4xl font-medium leading-[1.04] tracking-[-.04em] text-white sm:text-5xl lg:text-6xl"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.08, ease }}
          >
            Where the road problems are.
          </motion.h1>

          <motion.p
            className="mt-4 max-w-xl text-base leading-relaxed text-white/70"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.15, ease }}
          >
            Every marker comes from a saved RoadWatch report. New reports appear here automatically.
          </motion.p>

          <motion.div
            className="mt-7 flex flex-wrap items-center gap-4"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22, ease }}
          >
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              Refresh
            </button>
            <span className="rm-live-text inline-flex items-center gap-2 text-sm text-white/65">
              <span className="relative flex h-2.5 w-2.5">
                <span className="rm-live-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              Live{updatedAgo ? ` · updated ${updatedAgo}` : ""}
            </span>
          </motion.div>

          <motion.div
            className="mt-9 grid max-w-2xl gap-3 sm:grid-cols-3"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.3, ease }}
          >
            <Stat icon={MapPinned} label="Locations mapped">
              <CountUp value={mappableCount} />
            </Stat>
            <Stat icon={AlertTriangle} label="Need attention">
              <CountUp value={attention} />
            </Stat>
            <Stat icon={CalendarClock} label="Latest report">
              <span className="text-xl sm:text-2xl">{latest || "—"}</span>
            </Stat>
          </motion.div>
        </div>

        <motion.div
          className="hidden flex-col items-center gap-3 md:flex"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.25, ease }}
        >
          <Radar locations={locations} />
          <p className="text-xs font-medium tracking-wide text-white/60">SCANNING {formatNumber(mappableCount) ?? 0} LOCATIONS</p>
        </motion.div>
      </div>
    </div>
  );
}

/* ───────────────────────── map helpers ───────────────────────── */

function FitBounds({ points, signature }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) {
      map.setView(points[0], 15);
      return;
    }
    map.fitBounds(points, { padding: [48, 48], maxZoom: 16 });
    // refit only when the *set* of locations changes, not on every silent refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature]);
  return null;
}

function MapBridge({ onReady }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
  }, [map, onReady]);
  return null;
}

/* ───────────────────────── page ───────────────────────── */

export default function RoadMap() {
  const reduce = useReducedMotion();
  const { status, data, error, reload } = useApi(() => getRoadLocations(), []);

  // keep the last good data so a failed background refresh never blanks the page
  const lastGood = useRef([]);
  if (data) lastGood.current = data;
  const locations = data || lastGood.current;

  const mappable = useMemo(
    () => locations.filter((l) => typeof l.lat === "number" && typeof l.lng === "number"),
    [locations]
  );
  const points = useMemo(() => mappable.map((l) => [l.lat, l.lng]), [mappable]);
  const signature = useMemo(() => mappable.map((l) => l.id).join("|"), [mappable]);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [activeId, setActiveId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);   // list row being pointed at -> ring on its pin
  const [map, setMap] = useState(null);
  const [newIds, setNewIds] = useState(() => new Set());
  const [updatedAt, setUpdatedAt] = useState(null);
  const [, setTick] = useState(0);

  const markerRefs = useRef({});
  const itemRefs = useRef({});
  const knownIds = useRef(null);

  // freshness + "new report" detection
  useEffect(() => {
    if (!data) return;
    setUpdatedAt(Date.now());
    const ids = data.map((l) => l.id);
    if (knownIds.current) {
      const fresh = ids.filter((id) => !knownIds.current.has(id));
      if (fresh.length) setNewIds((prev) => new Set([...prev, ...fresh]));
    }
    knownIds.current = new Set(ids);
  }, [data]);

  // silent auto-refresh + relative-time ticker
  useEffect(() => {
    const refresh = window.setInterval(() => {
      if (!document.hidden) reload();
    }, REFRESH_MS);
    const tick = window.setInterval(() => setTick((n) => n + 1), 15000);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(tick);
    };
  }, [reload]);

  const counts = useMemo(() => {
    const c = { all: locations.length, good: 0, fair: 0, poor: 0, critical: 0 };
    locations.forEach((l) => {
      const k = toneKey(l);
      if (c[k] !== undefined) c[k] += 1;
    });
    return c;
  }, [locations]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return locations.filter((l) => {
      if (filter !== "all" && toneKey(l) !== filter) return false;
      if (!q) return true;
      return `${l.name || ""} ${damageOf(l) || ""}`.toLowerCase().includes(q);
    });
  }, [locations, query, filter]);

  const latest = useMemo(() => {
    const dates = locations.map((l) => toDate(l.lastReportedAt)).filter(Boolean);
    if (!dates.length) return null;
    const max = new Date(Math.max(...dates.map((d) => d.getTime())));
    return formatDate(max);
  }, [locations]);

  const select = useCallback(
    (location, { fly = true, scroll = false } = {}) => {
      setActiveId(location.id);
      if (map && fly && typeof location.lat === "number") {
        map.flyTo([location.lat, location.lng], Math.max(map.getZoom(), 15), { duration: reduce ? 0 : 0.9 });
        window.setTimeout(() => markerRefs.current[location.id]?.openPopup(), reduce ? 0 : 700);
      }
      if (scroll) itemRefs.current[location.id]?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    },
    [map, reduce]
  );

  const active = mappable.find((l) => l.id === activeId) || null;
  const hovered = hoveredId && hoveredId !== activeId ? mappable.find((l) => l.id === hoveredId) || null : null;
  const showMap = mappable.length > 0;
  const refreshing = status === "loading" && Boolean(data || lastGood.current.length);
  const initialLoad = status === "loading" && !locations.length;
  const updatedAgo = updatedAt ? timeAgo(updatedAt) : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />

      <MapHero
        locations={mappable}
        mappableCount={mappable.length}
        attention={counts.poor + counts.critical}
        latest={latest}
        refreshing={refreshing}
        onRefresh={reload}
        updatedAgo={updatedAgo}
      />

      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px] lg:pb-32">
        <div className="mx-auto w-full max-w-7xl">
          {!showMap && !initialLoad ? (
            <StateBlock
              status={status}
              error={error}
              onRetry={reload}
              emptyTitle="No road reports are available for the map yet."
              emptyText={
                locations.length
                  ? "The locations returned by your API do not include coordinates yet."
                  : "As soon as reports with a location arrive, they appear here as markers."
              }
            />
          ) : initialLoad ? (
            <div className="rm-map-grid grid gap-6 lg:grid-cols-[1.4fr_.6fr]" role="status" aria-label="Loading map">
              <div className="rm-map-box animate-pulse rounded-[28px] bg-muted" />
              <div className="rm-aside animate-pulse rounded-[28px] bg-muted" />
            </div>
          ) : (
            <div className="rm-map-grid grid gap-6 lg:grid-cols-[1.4fr_.6fr]">
              {/* ── map ── */}
              <div className="road-map rm-map-box relative h-[420px] overflow-hidden rounded-[28px] border border-border/60 shadow-[0_18px_50px_-24px_hsl(var(--primary)/.45)] lg:h-[600px]">
                <MapContainer center={[20, 0]} zoom={2} scrollWheelZoom={false} className="h-full w-full">
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution="&copy; OpenStreetMap contributors"
                  />
                  <MapBridge onReady={setMap} />
                  <FitBounds points={points} signature={signature} />

                  {active ? (
                    <Marker
                      key={`sel-${active.id}`}
                      position={[active.lat, active.lng]}
                      icon={selectedIcon}
                      interactive={false}
                      keyboard={false}
                      zIndexOffset={-500}
                    />
                  ) : null}

                  {hovered ? (
                    <Marker
                      key={`hov-${hovered.id}`}
                      position={[hovered.lat, hovered.lng]}
                      icon={hoverIcon}
                      interactive={false}
                      keyboard={false}
                      zIndexOffset={-400}
                    />
                  ) : null}

                  {mappable.map((location) => (
                    <Marker
                      key={location.id}
                      position={[location.lat, location.lng]}
                      icon={markerIcon(toneKey(location))}
                      ref={(el) => {
                        if (el) markerRefs.current[location.id] = el;
                      }}
                      eventHandlers={{ click: () => select(location, { fly: false, scroll: true }) }}
                    >
                      <Popup>
                        <strong>{location.name || "Road location"}</strong>
                        <div style={{ marginTop: 4 }}>
                          <span style={{ color: TONES[toneKey(location)].color, fontWeight: 600 }}>
                            {TONES[toneKey(location)].label}
                          </span>
                          {damageOf(location) ? ` · ${damageOf(location)}` : ""}
                        </div>
                        {formatDate(location.lastReportedAt) ? <div>Last report {formatDate(location.lastReportedAt)}</div> : null}
                        {location.id ? (
                          <div style={{ marginTop: 4 }}>
                            <Link to={`/reports/${location.id}`} className="font-semibold underline">
                              View report
                            </Link>
                          </div>
                        ) : null}
                      </Popup>
                    </Marker>
                  ))}
                </MapContainer>

                {/* legend */}
                <div className="pointer-events-none absolute bottom-4 left-4 z-[500] flex flex-wrap gap-x-3 gap-y-1 rounded-full border border-border/60 bg-card/90 px-4 py-2 text-[11px] font-medium text-card-foreground shadow-sm backdrop-blur-md">
                  {["good", "fair", "poor", "critical"].map((k) => (
                    <span key={k} className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: TONES[k].color }} />
                      {TONES[k].label}
                    </span>
                  ))}
                </div>
              </div>

              {/* ── locations list: fixed height, scrolls inside ── */}
              <aside className="rm-aside flex h-[520px] min-h-0 flex-col overflow-hidden rounded-[28px] border border-border/60 bg-card text-card-foreground shadow-[0_18px_50px_-24px_hsl(var(--primary)/.35)] lg:h-[600px]">
                <div className="shrink-0 space-y-3 px-5 pb-3 pt-5">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold">Locations</p>
                    <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                      {visible.length === locations.length ? `${locations.length} total` : `${visible.length} of ${locations.length}`}
                    </span>
                  </div>

                  <label className="relative block">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <input
                      aria-label="Search locations"
                      placeholder="Search road or damage type"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      className="w-full rounded-full border border-border/70 bg-background/70 py-2.5 pl-10 pr-4 text-sm outline-none transition-colors focus:border-primary"
                    />
                  </label>

                  <div className="rm-scroll -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Filter by road condition">
                    {FILTERS.map((f) => {
                      const on = filter === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setFilter(f)}
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            on
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border/70 text-muted-foreground hover:border-primary/50 hover:text-foreground"
                          }`}
                        >
                          {f !== "all" ? <span className="h-1.5 w-1.5 rounded-full" style={{ background: TONES[f].color }} /> : null}
                          {f === "all" ? "All" : TONES[f].label}
                          <span className="opacity-70">{counts[f]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <ul className="rm-scroll rm-list min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pb-4 pt-1" aria-label="Report locations">
                  {visible.map((location, index) => {
                    const tone = toneKey(location);
                    const isActive = location.id === activeId;
                    const hasCoords = typeof location.lat === "number" && typeof location.lng === "number";
                    const ago = timeAgo(location.lastReportedAt);
                    const damage = damageOf(location);
                    return (
                      <motion.li
                        key={location.id}
                        ref={(el) => {
                          if (el) itemRefs.current[location.id] = el;
                        }}
                        initial={reduce ? false : { opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.4, delay: reduce ? 0 : Math.min(index, 8) * 0.04, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <button
                          type="button"
                          onClick={() => select(location)}
                          onMouseEnter={() => hasCoords && setHoveredId(location.id)}
                          onMouseLeave={() => setHoveredId(null)}
                          onFocus={() => hasCoords && setHoveredId(location.id)}
                          onBlur={() => setHoveredId(null)}
                          disabled={!hasCoords}
                          aria-pressed={isActive}
                          className={`group relative w-full overflow-hidden rounded-[18px] border py-3 pl-5 pr-4 text-left text-sm transition-all duration-200 disabled:cursor-default ${
                            isActive
                              ? "border-primary/60 bg-primary/[0.06] shadow-sm"
                              : "border-border/60 hover:-translate-y-px hover:border-primary/40 hover:shadow-sm"
                          }`}
                        >
                          <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: TONES[tone].color }} aria-hidden="true" />
                          <div className="flex items-start justify-between gap-3">
                            <span className="line-clamp-2 break-words font-semibold leading-snug">
                              {location.name || "Unnamed location"}
                            </span>
                            <QualityPill tone={tone} />
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                            {damage ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3" aria-hidden="true" />
                                {damage}
                              </span>
                            ) : null}
                            {typeof location.qualityScore === "number" ? <span>Score {Math.round(location.qualityScore)}</span> : null}
                            {formatDate(location.lastReportedAt) ? (
                              <span>
                                {formatDate(location.lastReportedAt)}
                                {ago ? ` · ${ago}` : ""}
                              </span>
                            ) : null}
                            {newIds.has(location.id) ? (
                              <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-secondary-foreground">
                                New
                              </span>
                            ) : null}
                          </div>
                        </button>
                      </motion.li>
                    );
                  })}

                  {!visible.length ? (
                    <li className="px-2 py-10 text-center text-sm text-muted-foreground">
                      No locations match.{" "}
                      <button
                        type="button"
                        className="font-semibold text-primary underline"
                        onClick={() => {
                          setQuery("");
                          setFilter("all");
                        }}
                      >
                        Clear filters
                      </button>
                    </li>
                  ) : null}
                </ul>
              </aside>
            </div>
          )}

          {status === "error" && locations.length ? (
            <p className="mt-6 text-sm text-destructive">
              Couldn't refresh the map just now. {error?.message}{" "}
              <button type="button" onClick={reload} className="font-semibold underline">
                Retry
              </button>
            </p>
          ) : null}
        </div>
      </main>

      <Footer />

      <style>{`
        @keyframes rmDash { from { transform: translateX(0); } to { transform: translateX(-56px); } }
        @keyframes rmSweep { to { transform: rotate(360deg); } }
        @keyframes rmBlip {
          0% { opacity: 1; transform: translate(-50%, -50%) scale(1.9); }
          30% { opacity: .45; transform: translate(-50%, -50%) scale(1); }
          100% { opacity: .45; transform: translate(-50%, -50%) scale(1); }
        }
        .rm-blip { opacity: .45; animation: rmBlip ${RADAR_PERIOD}s linear infinite; }
        @keyframes rmPing { 0% { transform: scale(1); opacity: .7; } 80%, 100% { transform: scale(2.6); opacity: 0; } }
        .rm-live-ping { animation: rmPing 1.8s cubic-bezier(0,0,.2,1) infinite; }

        /* map markers */
        .rm-pin { position: relative; display: flex; width: 34px; height: 34px; align-items: center; justify-content: center; animation: road-marker-pop 480ms cubic-bezier(.22,1,.36,1) both; }
        .rm-pin-dot { position: relative; z-index: 1; width: 18px; height: 18px; border-radius: 9999px; background: var(--c); border: 3px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,.35); transition: transform .2s; }
        .rm-pin:hover .rm-pin-dot { transform: scale(1.2); }
        .rm-pin-ring { position: absolute; inset: 6px; border-radius: 9999px; background: var(--c); opacity: 0; }
        .rm-pin-alert .rm-pin-ring { animation: rmPinRing 2s ease-out infinite; }
        @keyframes rmPinRing { 0% { transform: scale(.6); opacity: .55; } 100% { transform: scale(2.4); opacity: 0; } }

        /* selected location highlight */
        .rm-hover { display: block; width: 48px; height: 48px; border-radius: 9999px; border: 3px solid hsl(151 32% 22% / .85); background: hsl(151 32% 22% / .12); animation: rmHoverIn .25s cubic-bezier(.22,1,.36,1) both; }
        @keyframes rmHoverIn { from { transform: scale(.5); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        @media (prefers-reduced-motion: reduce) { .rm-hover { animation: none; } }
        .rm-sel { position: relative; display: block; width: 72px; height: 72px; }
        .rm-sel span { position: absolute; inset: 14px; border-radius: 9999px; border: 2px solid hsl(151 32% 22%); animation: rmSel 1.6s ease-out infinite; }
        .rm-sel span:nth-child(2) { animation-delay: .8s; }
        @keyframes rmSel { 0% { transform: scale(.5); opacity: .9; } 100% { transform: scale(1.5); opacity: 0; } }

        /* slim scrollbars */
        .rm-scroll { scrollbar-width: thin; scrollbar-color: hsl(var(--border)) transparent; }
        .rm-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
        .rm-scroll::-webkit-scrollbar-thumb { background: hsl(var(--border)); border-radius: 9999px; }



        /* ── layout safety net: plain CSS so sizes/grids never depend on Tailwind rebuilding ── */
        .rm-hero-grid { display: grid; gap: 2.5rem; align-items: center; }
        @media (min-width: 1024px) { .rm-hero-grid { grid-template-columns: 1fr auto; } }
        .rm-radar { position: relative; width: 220px; height: 220px; margin: 0 auto; flex-shrink: 0; }
        @media (min-width: 640px) { .rm-radar { width: 250px; height: 250px; } }
        .rm-stat { background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.2); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
        .rm-stat-label, .rm-live-text { color: rgba(255,255,255,.7); }
        .rm-map-grid { display: grid; gap: 1.5rem; }
        @media (min-width: 1024px) { .rm-map-grid { grid-template-columns: 1.4fr .6fr; } }
        .rm-map-box { position: relative; height: 420px; overflow: hidden; min-width: 0; }
        .rm-map-box .leaflet-container { height: 100%; width: 100%; }
        @media (min-width: 1024px) { .rm-map-box { height: 600px; } }
        .rm-aside { display: flex; flex-direction: column; height: 520px; min-height: 0; min-width: 0; overflow: hidden; }
        @media (min-width: 1024px) { .rm-aside { height: 600px; } }
        .rm-list { flex: 1 1 0%; min-height: 0; overflow-y: auto; }

        @media (prefers-reduced-motion: reduce) {
          .rm-blip, .rm-live-ping, .rm-pin-alert .rm-pin-ring, .rm-sel span { animation: none !important; }
        }
      `}</style>
    </div>
  );
}
