import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import Header from "@/components/roadwatch/Header";
import Footer from "@/components/roadwatch/Footer";
import PageHero from "@/components/roadwatch/PageHero";
import GlassSelect from "@/components/roadwatch/GlassSelect";
import StateBlock from "@/components/roadwatch/StateBlock";
import SegmentMap from "@/components/roadwatch/deterioration/SegmentMap";
import RoadProfile from "@/components/roadwatch/deterioration/RoadProfile";
import SegmentHistory from "@/components/roadwatch/deterioration/SegmentHistory";
import useApi from "@/hooks/useApi";
import { getDeterioration } from "@/services/api";
import { REPAIR_LINE, colorOf, fmtMonth, groupSegments, roadMonths, scoreAt, segLabel, segmentCount } from "@/lib/segments";

const ease = [0.22, 1, 0.36, 1];
const CARD = "rounded-[28px] bg-card p-6 text-card-foreground shadow-[0_1px_0_hsl(var(--border)),0_24px_60px_-40px_hsl(var(--primary)/.45)] sm:p-7";

/* Deterioration tracking: pick an area, see its roads as 100 m segments, how each road has worn,
   and any segment's full score history. Data: GET /api/deterioration (backend/deterioration.py). */
export default function SegmentDeterioration() {
  const { status, data, error, reload } = useApi(() => getDeterioration(), []);
  const areas = useMemo(() => groupSegments(data?.segments || []), [data]);
  const [zone, setZone] = useState("");
  const [roadName, setRoadName] = useState("");
  const [segId, setSegId] = useState(null);
  const historyRef = useRef(null);

  const area = areas.find((a) => a.zone === zone) || areas[0];
  const road = area?.roads.find((r) => r.road === roadName) || area?.roads[0];
  const segs = road?.segments || [];
  const seg = segs.find((s) => s.id === segId) || null;

  useEffect(() => { setSegId(null); }, [zone, roadName]);
  const pickSegment = (id) => {
    setSegId((cur) => (cur === id ? null : id));
    window.setTimeout(() => historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header solid />
      <PageHero
        label="Deterioration tracking"
        title="Every 100 m of the road, tracked month by month."
        description="Pick an area and a road. Each dot is a 100 m segment; click one to see how its score changed over time."
      >
        {areas.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <GlassSelect
              glass
              className="min-w-[260px]"
              aria-label="Area"
              value={area?.zone === areas[0]?.zone ? "" : area?.zone}
              onChange={(v) => { setZone(v || areas[0].zone); setRoadName(""); }}
              placeholder={`${areas[0].zone} · ${segmentCount(areas[0])} segments`}
              options={areas.slice(1).map((a) => ({ value: a.zone, label: `${a.zone} · ${segmentCount(a)} segments` }))}
            />
            {area.roads.map((r) => {
              const on = r.road === road.road;
              const avg = r.segments.reduce((n, s) => n + s.current, 0) / r.segments.length;
              return (
                <button key={r.road} type="button" onClick={() => setRoadName(r.road)}
                  className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold backdrop-blur-md transition-colors ${
                    on ? "border-white bg-white text-primary" : "border-white/25 bg-white/10 text-white hover:bg-white/15"}`}>
                  <i className="h-2 w-2 rounded-full" style={{ background: colorOf(avg) }} />
                  {r.road}
                  <span className={`text-xs font-medium ${on ? "text-primary/60" : "text-white/60"}`}>{r.segments.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </PageHero>

      <main className="flex-1 px-5 pb-24 pt-10 sm:px-8 lg:px-[60px]">
        <div className="mx-auto w-full max-w-7xl">
          {!road ? (
            <StateBlock status={status} error={error} onRetry={reload}
              emptyTitle="No road segments yet."
              emptyText="Save analysed photos with a location, a few weeks apart, to start tracking how roads change. Running `python seed_demo.py` in the backend adds demo roads." />
          ) : (
            <>
              <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
                <motion.section className={CARD} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
                  <p className="seg-subtitle">{area.zone} · {road.road}, {segs.length} {segs.length === 1 ? "segment" : "segments"}</p>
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
                </motion.section>

                <motion.section className={CARD} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.08, ease }}>
                  <RoadSummary road={road} onPick={pickSegment} />
                </motion.section>
              </div>

              <motion.section className={`${CARD} mt-5`} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.5, ease }}>
                <p className="seg-subtitle">{road.road}, start to end</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  The road's condition along its length. The shaded gap is how much it has worn. Click a dot for that segment's history.
                </p>
                <div className="mt-3"><RoadProfile segments={segs} selectedId={segId} onSelect={pickSegment} /></div>
              </motion.section>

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
        </div>
      </main>
      <Footer />
    </div>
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
