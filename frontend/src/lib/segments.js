/* Helpers for the Deterioration page: grouping segments by area and road,
   ordering them along the road, condition colours and monthly profiles. */

export const REPAIR_LINE = 40;

// muted condition palette, Critical -> Good
export const PALETTE = ["#a8402e", "#c9693d", "#d99a4e", "#d9c27a", "#a9c18a", "#6fa27a", "#3f7f5e"];
export const colorOf = (v) =>
  typeof v === "number" ? PALETTE[Math.max(0, Math.min(6, Math.floor((v - 20) / 12)))] : "#c7d1ca";
export const conditionOf = (v) => (v >= 80 ? "Good" : v >= 60 ? "Fair" : v >= 40 ? "Poor" : "Critical");

const R = 6371000;
export function metres(a, b) {
  const p1 = (a.lat * Math.PI) / 180, p2 = (b.lat * Math.PI) / 180;
  const dp = p2 - p1, dl = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Order a road's segments from one end to the other and give each its distance along the road (km).
 *  Uses the main direction of the segment centres (first principal axis), which suits most roads. */
export function orderAlongRoad(segs) {
  if (segs.length < 2) return segs.map((s) => ({ ...s, km: 0 }));
  const lat0 = segs.reduce((a, s) => a + s.lat, 0) / segs.length;
  const lng0 = segs.reduce((a, s) => a + s.lng, 0) / segs.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const pts = segs.map((s) => [(s.lng - lng0) * k, s.lat - lat0]);
  let sxx = 0, syy = 0, sxy = 0;
  pts.forEach(([x, y]) => { sxx += x * x; syy += y * y; sxy += x * y; });
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const dir = [Math.cos(angle), Math.sin(angle)];
  // start from the west / south end so the order is stable
  const flip = dir[0] < 0 || (Math.abs(dir[0]) < 1e-9 && dir[1] < 0) ? -1 : 1;
  // start at one end (lowest along the main direction), then walk to the nearest unvisited segment:
  // follows curves better than sorting by the projection alone
  const proj = segs.map((s, i) => flip * (pts[i][0] * dir[0] + pts[i][1] * dir[1]));
  const left = new Set(segs.map((_, i) => i));
  let cur = proj.indexOf(Math.min(...proj));
  const ordered = [];
  while (left.size) {
    left.delete(cur);
    ordered.push(segs[cur]);
    let best = null, bestD = Infinity;
    left.forEach((j) => { const d = metres(segs[cur], segs[j]); if (d < bestD) { bestD = d; best = j; } });
    if (best === null) break;
    cur = best;
  }
  // a segment left behind by the walk (e.g. one slightly off the line) would cause a long jump back:
  // re-insert such segments where they add the least distance
  for (let pass = 0; pass < 3; pass++) {
    const steps = ordered.slice(1).map((s, i) => metres(ordered[i], s)).sort((x, y) => x - y);
    const med = steps[steps.length >> 1] || 100;
    for (let i = ordered.length - 1; i > 0; i--) {
      if (metres(ordered[i - 1], ordered[i]) <= 3 * med) continue;
      const [node] = ordered.splice(i, 1);
      let bestAt = 0, bestCost = Infinity;
      for (let j = 0; j <= ordered.length; j++) {
        const a = ordered[j - 1], b = ordered[j];
        const cost = (a ? metres(a, node) : 0) + (b ? metres(node, b) : 0) - (a && b ? metres(a, b) : 0);
        if (cost < bestCost) { bestCost = cost; bestAt = j; }
      }
      ordered.splice(bestAt, 0, node);
    }
  }
  let km = 0;
  return ordered.map((s, i) => {
    if (i) km += metres(ordered[i - 1], s) / 1000;
    return { ...s, km };
  });
}

/** areas -> roads -> ordered segments. Only segments with at least one scored report. */
export function groupSegments(segments = []) {
  // real reports and the built-in example roads are kept apart; real areas always come first
  const areas = new Map();
  segments
    .filter((s) => s.reports?.some((r) => typeof r.score === "number"))
    .forEach((s) => {
      const key = `${s.sample ? 1 : 0}|${s.zone}`;
      if (!areas.has(key)) areas.set(key, { zone: s.zone, sample: !!s.sample, roads: new Map() });
      const roads = areas.get(key).roads;
      if (!roads.has(s.road)) roads.set(s.road, []);
      roads.get(s.road).push(s);
    });
  return [...areas.entries()]
    .map(([key, a]) => ({
      key,
      zone: a.zone,
      sample: a.sample,
      roads: [...a.roads.entries()]
        .map(([road, segs]) => ({ road, segments: orderAlongRoad(segs) }))
        .sort((x, y) => y.segments.length - x.segments.length),
    }))
    .sort((x, y) => (x.sample - y.sample) || (count(y) - count(x)));
}
const count = (area) => area.roads.reduce((n, r) => n + r.segments.length, 0);
export const segmentCount = count;

const monthKey = (d) => String(d).slice(0, 7);

/** Month keys covered by a road's reports, oldest first. */
export function roadMonths(segs) {
  const keys = new Set();
  segs.forEach((s) => s.reports.forEach((r) => typeof r.score === "number" && keys.add(monthKey(r.date))));
  return [...keys].sort();
}

/** A segment's score at the end of a month: its latest report up to then (null before its first report). */
export function scoreAt(seg, key) {
  let v = null;
  for (const r of seg.reports) {
    if (typeof r.score !== "number") continue;
    if (monthKey(r.date) <= key) v = r.score;
  }
  return v;
}

export const segLabel = (s, segs) => {
  const i = segs.indexOf(s);
  const next = segs[i + 1];
  const len = next ? next.km - s.km : 0.1;
  return `${s.km.toFixed(1)}–${(s.km + Math.max(0.1, len)).toFixed(1)} km`;
};

export const fmtDay = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
export const fmtDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
export const fmtMonth = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });

export function repairText(seg) {
  if (seg.rate === null || seg.rate === undefined) return seg.current < REPAIR_LINE ? "Now" : "Not enough data";
  if (seg.current < REPAIR_LINE) return "Now";
  if (!seg.forecast_date) return "Not expected";
  const days = Math.round((new Date(seg.forecast_date) - Date.now()) / 864e5);
  if (days <= 0) return "Now";
  if (days > 365) return "Not within a year";
  if (days > 70) return `~${Math.round(days / 30.44)} months`;
  return days < 14 ? `${days} days` : `~${Math.round(days / 7)} weeks`;
}

export const DAMAGE_NAMES = {
  pothole: "Pothole", alligator_crack: "Alligator crack", longitudinal_crack: "Longitudinal crack",
  transverse_crack: "Transverse crack", other_corruption: "Other damage",
};
export const damageName = (k) => DAMAGE_NAMES[k] || String(k).replace(/_/g, " ");
