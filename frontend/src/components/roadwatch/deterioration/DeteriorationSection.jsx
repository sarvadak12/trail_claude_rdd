import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import GlassSelect from "@/components/roadwatch/GlassSelect";
import StateBlock from "@/components/roadwatch/StateBlock";
import SegmentMap from "@/components/roadwatch/deterioration/SegmentMap";
import RoadProfile from "@/components/roadwatch/deterioration/RoadProfile";
import SegmentHistory from "@/components/roadwatch/deterioration/SegmentHistory";
import useApi from "@/hooks/useApi";
import { getDeterioration } from "@/services/api";
import EXAMPLES from "@/content/exampleSegments.json";
import { REPAIR_LINE, colorOf, fmtMonth, groupSegments, roadMonths, scoreAt, segLabel, segmentCount } from "@/lib/segments";

const ease = [0.22, 1, 0.36, 1];
const plural = (n) => `${n} ${n === 1 ? "segment" : "segments"}`;
const areaLabel = (a) => `Area: ${a.zone}${a.sample ? " (example)" : ""} · ${plural(segmentCount(a))}`;
const CARD = "rounded-[28px] bg-card p-6 text-card-foreground shadow-[0_1px_0_hsl(var(--border)),0_24px_60px_-40px_hsl(var(--primary)/.45)] sm:p-7";
const LIGHT_TRIGGER = "rounded-full border border-border bg-card/70 backdrop-blur-md px-5 py-3 text-sm font-semibold text-foreground shadow-[0_8px_24px_-16px_hsl(var(--primary)/.5)] hover:border-primary/40";

/* Deterioration by road segment: pick an area and a road, see each 100 m segment on the map,
   how the road has worn from start to end, and any segment's full score history.
   Used on the Road history page and on /deterioration-tracking. Data: GET /api/deterioration. */
export default function DeteriorationSection({ showHeading = true }) {
  const { status, data, error, reload } = useApi(() => getDeterioration(), []);
  // real segments from the database first, then the example roads that always ship with the site
  const areas = useMemo(() => groupSegments([...(data?.segments || []), ...EXAMPLES]), [data]);
  const [zone, setZone] = useState("");
  const [roadName, setRoadName] = useState("");
  const [segId, setSegId] = useState(null);
  const historyRef = useRef(null);

  // open on live data once it has a few segments; until then on the example roads
  const start = areas.find((a) => !a.sample && segmentCount(a) >= 3) || areas.find((a) => a.sample) || areas[0];
  const area = areas.find((a) => a.key === zone) || start;
  const road = area?.roads.find((r) => r.road === roadName) || area?.roads[0];
  const segs = road?.segments || [];
  const seg = segs.find((s) => s.id === segId) || null;

  useEffect(() => { setSegId(null); }, [zone, roadName]);
  const pickSegment = (id) => {
    setSegId((cur) => (cur === id ? null : id));
    window.setTimeout(() => historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <section id="deterioration" className="scroll-mt-24">
      {showHeading && (
        <div className="mb-5">
          <h2 className="seg-title">Road deterioration, segment by segment</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">Every 100 m of the road, tracked month by month. Pick an area and a road, then click a dot.</p>
        </div>
      )}
      {areas.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2.5">
          <GlassSelect
            glass
            className="min-w-[260px]"
            triggerClassName={LIGHT_TRIGGER}
            aria-label="Area"
            value={area?.key === start?.key ? "" : area?.key}
            onChange={(v) => { setZone(v || start.key); setRoadName(""); }}
            placeholder={areaLabel(start)}
            options={areas.filter((a) => a.key !== start.key).map((a) => ({ value: a.key, label: areaLabel(a) }))}
          />
          {area.roads.map((r) => {
            const on = r.road === road.road;
            const avg = r.segments.reduce((n, s) => n + s.current, 0) / r.segments.length;
            return (
              <button key={r.road} type="button" onClick={() => setRoadName(r.road)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition-colors ${
                  on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-primary/5"}`}>
                <i className="h-2 w-2 rounded-full" style={{ background: colorOf(avg) }} />
                {r.road}
                <span className={`text-xs font-medium ${on ? "text-primary-foreground/70" : "text-muted-foreground"}`}>{r.segments.length}</span>
              </button>
            );
          })}
        </div>
      )}
      {status === "error" && (
        <p className="mb-4 text-[13px] text-muted-foreground">
          Could not load live reports ({error?.message || "backend offline"}); showing the example roads.{" "}
          <button type="button" onClick={reload} className="font-semibold underline">Retry</button>
        </p>
      )}
      {!road ? (
        <StateBlock status={status} error={error} onRetry={reload}
          emptyTitle="No road segments yet."
          emptyText="Save analysed photos with a location, a few weeks apart, to start tracking how roads change. Running `python seed_demo.py` in the backend adds demo roads." />
      ) : (
        <>
          <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
            <motion.div className={CARD} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, ease }}>
              <p className="seg-subtitle">
                {area.zone} · {road.road}, {segs.length} {segs.length === 1 ? "segment" : "segments"}
                {area.sample && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 align-middle text-[11px] font-semibold">Example data</span>}
              </p>
              <p className="mt-1 text-[13px] text-muted-foreground">Each dot is a 100 m segment, coloured by its condition today. Click a dot.</p>
              <div className="mt-4">
                <SegmentMap area={area} roadName={road.road} selectedId={segId} onSelectSegment={pickSegment} onSelectRoad={setRoadName} />
              </div>
              <div className="mt-3 flex flex-wrap gap-3.5 text-xs text-muted-foreground">
                {[["#3f7f5e", "Good"], ["#a9c18a", "Fair"], ["#d99a4e", "Poor"], ["#a8402e", "Critical"]].map(([c, l]) => (
                  <span key={l} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>
                ))}
                <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full border-[1.5px] border-[#9fb3a6] bg-white" />Other roads in {area.zone}</span>
              </div>
            </motion.div>
            <motion.div className={CARD} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, delay: 0.08, ease }}>
              <RoadSummary road={road} onPick={pickSegment} />
            </motion.div>
          </div>

          <motion.div className={`${CARD} mt-5`} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, ease }}>
            <p className="seg-subtitle">{road.road}, start to end</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              The road's condition along its length. The shaded gap is how much it has worn. Click a dot for that segment's history.
            </p>
            <div className="mt-3"><RoadProfile segments={segs} selectedId={segId} onSelect={pickSegment} /></div>
          </motion.div>

          <div ref={historyRef} className="scroll-mt-24">
            {seg && (
              <motion.div className="mt-5" key={seg.id} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
                <SegmentHistory segment={seg} road={road.road} area={area.zone} label={segLabel(seg, segs)} onClose={() => setSegId(null)} />
              </motion.div>
            )}
          </div>

          <p className="mt-5 text-[12.5px] leading-relaxed text-muted-foreground">
            A segment is about 100 m of one road: reports within 50 m of its centre on the same road are grouped into it.
            Its trend is a robust line through its scores (Theil–Sen), shown once it has 3 or more reports on 2 or more days;
            a jump of 25+ points is treated as a repair and the trend restarts. Below {REPAIR_LINE} the road needs repair.
          </p>
        </>
      )}
    </section>
  );
}

function RoadSummary({ road, onPick }) {
  const segs = road.segments;
  const months = roadMonths(segs);
  const avgAt = (key) => {
    const v = segs.map((s) => scoreAt(s, key)).filter((x) => x !== null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  };
  const then = avgAt(months[0]), now = Math.round(segs.reduce((a, s) => a + s.current, 0) / segs.length);
  const worst = segs.filter((s) => typeof s.rate === "number").sort((a, b) => a.rate - b.rate).slice(0, 4);
  return (
    <>
      <p className="seg-subtitle">{road.road}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">{segs.length} segments · {segs[segs.length - 1].km.toFixed(1)} km tracked</p>
      <div className="mt-4 text-[40px] font-medium leading-none tracking-[-1.2px]">
        {then !== null ? <>{then} → </> : null}
        <span style={{ color: then !== null && now < then - 5 ? "#b9533a" : undefined }}>{now}</span>
        <small className="ml-2 text-sm font-medium tracking-normal text-muted-foreground">average {then !== null ? `since ${fmtMonth(months[0])}` : "now"}</small>
      </div>
      <div className="mt-4 grid grid-cols-3 border-t border-border">
        <div className="pt-3.5"><span className="text-[12.5px] text-muted-foreground">Getting worse</span><b className="mt-0.5 block text-xl font-semibold">{segs.filter((s) => s.rate <= -1).length} of {segs.length}</b></div>
        <div className="pt-3.5"><span className="text-[12.5px] text-muted-foreground">Critical now</span><b className="mt-0.5 block text-xl font-semibold text-[#b9533a]">{segs.filter((s) => s.current < REPAIR_LINE).length}</b></div>
        <div className="pt-3.5"><span className="text-[12.5px] text-muted-foreground">Worst stretch</span><b className="mt-0.5 block text-xl font-semibold">{worst[0] ? segLabel(worst[0], segs) : "–"}</b></div>
      </div>
      <p className="mb-1 mt-5 text-[13px] text-muted-foreground">Fastest declining segments</p>
      {worst.length ? worst.map((s) => (
        <button key={s.id} type="button" onClick={() => onPick(s.id)}
          className="flex w-full items-center justify-between border-t border-border py-3 text-left text-sm transition-colors hover:bg-primary/5">
          <span className="flex items-center gap-2.5"><i className="h-3 w-3 rounded-full" style={{ background: colorOf(s.current) }} />{segLabel(s, segs)}</span>
          <span><b className={s.rate < 0 ? "text-[#b9533a]" : "text-[#3f7f5e]"}>{s.rate > 0 ? "+" : ""}{s.rate.toFixed(1)}</b><span className="text-muted-foreground"> /month</span></span>
        </button>
      )) : <p className="border-t border-border pt-3 text-sm text-muted-foreground">No trends yet: segments need 3+ reports on 2+ days.</p>}
    </>
  );
}
