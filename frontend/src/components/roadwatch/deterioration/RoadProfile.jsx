import { useState } from "react";
import { REPAIR_LINE, colorOf, fmtMonth, roadMonths, scoreAt, segLabel } from "@/lib/segments";

/* The road from start to end: condition in the first month (light line) and now (dark line).
   The shaded gap is how much the road has worn. One dot per segment; click to open its history. */
export default function RoadProfile({ segments, selectedId, onSelect }) {
  const [hover, setHover] = useState(null);
  const months = roadMonths(segments);
  if (!segments.length || !months.length) return null;
  const firstKey = months[0], lastKey = months[months.length - 1];
  const mids = months.slice(1, -1).filter((_, i, a) => a.length <= 3 || i % Math.ceil(a.length / 3) === 1);

  const W = 1100, H = 300, L = 40, R = 16, T = 16, B = 30;
  const span = Math.max(0.1, segments[segments.length - 1].km);
  const X = (km) => L + 14 + (km / span) * (W - L - R - 28);
  const Y = (v) => T + ((100 - v) / 100) * (H - T - B);

  // a segment with no report yet in a month borrows its first known score (drawing only)
  const firstKnown = (s) => s.reports.find((r) => typeof r.score === "number")?.score ?? 70;
  const line = (key) => segments.map((s) => [X(s.km), Y(scoreAt(s, key) ?? firstKnown(s))]);
  const smooth = (pts) => pts.map((p, i) => {
    if (!i) return `M${p[0]} ${p[1]}`;
    const q = pts[i - 1], cx = (q[0] + p[0]) / 2;
    return `C${cx} ${q[1]}, ${cx} ${p[1]}, ${p[0]} ${p[1]}`;
  }).join(" ");
  const start = line(firstKey), now = line(lastKey);
  // the gap between the two lines, piece by piece: red where the road wore, green where it was repaired
  const curve = (p, q) => { const cx = (p[0] + q[0]) / 2; return `C${cx} ${p[1]}, ${cx} ${q[1]}, ${q[0]} ${q[1]}`; };
  const pieces = start.slice(1).map((_, i) => {
    const a0 = start[i], a1 = start[i + 1], b0 = now[i], b1 = now[i + 1];
    const worn = (b0[1] + b1[1]) - (a0[1] + a1[1]) >= 0;   // larger y = lower score
    return { d: `M${a0[0]} ${a0[1]} ${curve(a0, a1)} L${b1[0]} ${b1[1]} ${curve(b1, b0)} Z`, worn };
  });

  const tickEvery = span > 2.5 ? 1 : span > 1.2 ? 0.5 : 0.2;
  const ticks = [];
  for (let k = 0; k <= span + 1e-6; k += tickEvery) ticks.push(k);
  const hov = hover !== null ? segments[hover] : null;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" onMouseLeave={() => setHover(null)}>
        {[0, 40, 80, 100].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={v === REPAIR_LINE ? "#b9533a" : "#e3e9e5"}
              strokeDasharray={v === REPAIR_LINE ? "3 5" : undefined} opacity={v === REPAIR_LINE ? 0.55 : 1} />
            <text x={L - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="#8aa194">{v}</text>
          </g>
        ))}
        {ticks.map((k) => (
          <text key={k} x={X(k)} y={H - 8} textAnchor="middle" fontSize="11" fill="#8aa194">{k.toFixed(1)} km</text>
        ))}
        {pieces.map((p, i) => <path key={i} d={p.d} fill={p.worn ? "#b9533a" : "#3f7f5e"} opacity={p.worn ? 0.13 : 0.12} />)}
        {segments.length > 1 && mids.map((k) => (
          <path key={k} d={smooth(line(k))} fill="none" stroke="#9fb3a6" strokeWidth="1" opacity=".45" />
        ))}
        {segments.length > 1 && <path d={smooth(start)} fill="none" stroke="#9fb3a6" strokeWidth="2" />}
        {segments.length > 1 && <path className="rw-draw" d={smooth(now)} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.6" />}
        {selectedId && (() => {
          const s = segments.find((x) => x.id === selectedId);
          return s ? <line x1={X(s.km)} x2={X(s.km)} y1={T} y2={H - B} stroke="hsl(var(--primary))" opacity=".18" /> : null;
        })()}
        {segments.map((s, i) => {
          const on = s.id === selectedId;
          return (
            <circle key={s.id} className="rw-pop cursor-pointer" style={{ animationDelay: `${0.4 + i * 0.02}s` }}
              cx={X(s.km)} cy={now[i][1]} r={on ? 9 : 6} fill={colorOf(s.current)}
              stroke={on ? "hsl(var(--primary))" : "hsl(var(--card))"} strokeWidth={on ? 3 : 2.5}
              onMouseEnter={() => setHover(i)} onClick={() => onSelect(s.id)}>
              <title>{segLabel(s, segments)}</title>
            </circle>
          );
        })}
        {hov && (() => {
          const i = hover, cx = X(hov.km), cy = now[i][1];
          const a = scoreAt(hov, firstKey), b = scoreAt(hov, lastKey);
          const bw = 176, bx = Math.min(Math.max(cx - bw / 2, L), W - R - bw), by = cy > 110 ? cy - 70 : cy + 16;
          return (
            <g pointerEvents="none">
              <rect x={bx} y={by} width={bw} height="54" rx="12" fill="hsl(var(--primary))" />
              <text x={bx + 12} y={by + 21} fontSize="15" fontWeight="700" fill="#fff">{Math.round(hov.current)}/100</text>
              <text x={bx + 12} y={by + 38} fontSize="11.5" fill="#e4ede6">{segLabel(hov, segments)}</text>
              <text x={bx + 12} y={by + 50} fontSize="10.5" fill="#c9d8cd">
                {a !== null ? `${fmtMonth(firstKey)} ${Math.round(a)} → ` : ""}{fmtMonth(lastKey)} {Math.round(b)}
              </text>
            </g>
          );
        })()}
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-[3px] w-4 rounded bg-[#9fb3a6]" />{fmtMonth(firstKey)}</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-[3px] w-4 rounded bg-primary" />{fmtMonth(lastKey)} (now)</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-4 rounded bg-[#b9533a]/25" />Worn since {fmtMonth(firstKey)}</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2 w-4 rounded bg-[#3f7f5e]/25" />Better (repaired)</span>
        <span className="inline-flex items-center gap-1.5"><i className="inline-block w-4 border-t border-dashed border-[#b9533a]" />Needs repair (40)</span>
      </div>
    </div>
  );
}
