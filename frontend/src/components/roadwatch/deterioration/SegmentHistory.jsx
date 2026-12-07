import { useState } from "react";
import { REPAIR_LINE, colorOf, conditionOf, damageName, fmtDate, fmtDay, repairText } from "@/lib/segments";

const DAY = 864e5;
const BANDS = [
  [100, 80, "#3f7f5e", "#3f7f5e", "Good"],
  [80, 60, "#a9c18a", "#7d9a63", "Fair"],
  [60, 40, "#d99a4e", "#c0822f", "Poor"],
  [40, 0, "#a8402e", "#a8402e", "Critical"],
];

/* One segment's history: score at every report, trend forecast, repairs, and the list of reports. */
export default function SegmentHistory({ segment, road, area, label, onClose }) {
  const [hover, setHover] = useState(null);
  const [pick, setPick] = useState(null);
  const R = segment.reports.filter((r) => typeof r.score === "number");
  if (!R.length) return null;
  const first = R[0], last = R[R.length - 1];
  const repairedAt = segment.repaired_at ? new Date(segment.repaired_at).getTime() : null;
  const since = repairedAt ? R.find((r) => new Date(r.date).getTime() >= repairedAt) : first;
  const diff = Math.round(last.score - since.score);
  const rate = segment.rate;

  // chart frame: from the first report month to ~2 months after today
  const W = 720, H = 300, L = 34, Rt = 16, T = 14, B = 30;
  const t = (d) => new Date(d).getTime();
  const start = new Date(first.date); start.setDate(1);
  const end = new Date(); end.setMonth(end.getMonth() + 2, 1);
  const x0 = start.getTime(), x1 = Math.max(end.getTime(), t(last.date) + 30 * DAY);
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - Rt);
  const Y = (v) => T + ((100 - v) / 100) * (H - T - B);
  const now = Date.now();

  const months = [];
  for (const m = new Date(x0); m.getTime() <= x1; m.setMonth(m.getMonth() + 1)) months.push(new Date(m));
  const step = Math.max(1, Math.ceil(months.length / 9));

  const groups = repairedAt
    ? [R.filter((r) => t(r.date) < repairedAt), R.filter((r) => t(r.date) >= repairedAt)].filter((g) => g.length)
    : [R];
  const path = (g) => g.map((r, i) => `${i ? "L" : "M"}${X(t(r.date))} ${Y(r.score)}`).join(" ");
  const tail = groups[groups.length - 1];
  const fill = `M${X(t(tail[0].date))} ${Y(0)} ${tail.map((r) => `L${X(t(r.date))} ${Y(r.score)}`).join(" ")} L${X(t(tail[tail.length - 1].date))} ${Y(0)} Z`;
  const tone = colorOf(last.score);

  // forecast: continue the trend from the latest report
  let forecast = null, hit = null;
  if (typeof rate === "number") {
    const slopeDay = rate / 30.44;
    const fEnd = segment.forecast_date ? Math.min(x1, Math.max(t(segment.forecast_date), now + 20 * DAY)) : x1;
    const at = (v) => last.score + slopeDay * ((v - t(last.date)) / DAY);
    forecast = { x1: X(t(last.date)), y1: Y(last.score), x2: X(fEnd), y2: Y(Math.max(0, Math.min(100, at(fEnd)))) };
    if (segment.forecast_date && t(segment.forecast_date) < x1) hit = t(segment.forecast_date);
  }
  const people = new Set(R.map((r) => r.reporter)).size;
  const sel = pick ?? hover;

  return (
    <section className="rounded-[28px] bg-card p-6 text-card-foreground shadow-[0_1px_0_hsl(var(--border)),0_24px_60px_-40px_hsl(var(--primary)/.45)] sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground">
        <span>{area} › {road} › <b className="text-foreground">Segment {label}</b></span>
        {onClose && <button type="button" onClick={onClose} className="font-semibold underline-offset-2 hover:underline">Close</button>}
      </div>
      <div className="mt-2.5 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 className="seg-title">{road}, {label}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {R.length} {R.length === 1 ? "report" : "reports"} from {people} {people === 1 ? "person" : "people"} · {fmtDate(first.date)} to {fmtDate(last.date)}
          </p>
        </div>
        <div className="flex items-baseline gap-3.5">
          <div><span className="text-[46px] font-medium leading-none tracking-[-1.4px]" style={{ color: colorOf(first.score) }}>{Math.round(first.score)}</span><small className="mt-1 block text-xs text-muted-foreground">{fmtDay(first.date)}</small></div>
          <span className="text-[22px] text-muted-foreground">→</span>
          <div><span className="text-[46px] font-medium leading-none tracking-[-1.4px]" style={{ color: tone }}>{Math.round(last.score)}</span><small className="mt-1 block text-xs text-muted-foreground">{fmtDay(last.date)}</small></div>
          <span className="ml-2 rounded-full px-3 py-1 text-xs font-bold" style={{ background: `${tone}1f`, color: tone }}>{conditionOf(last.score)}</span>
        </div>
      </div>

      <div className="mt-6 grid gap-7 lg:grid-cols-[1.35fr_.9fr]">
        <div>
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" onMouseLeave={() => setHover(null)}>
            <defs>
              <linearGradient id={`hg-${segment.id}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={tone} stopOpacity=".16" /><stop offset="1" stopColor={tone} stopOpacity="0" />
              </linearGradient>
            </defs>
            {BANDS.map(([a, b, fillC, textC, name]) => (
              <g key={name}>
                <rect x={L} y={Y(a)} width={W - L - Rt} height={Y(b) - Y(a)} fill={fillC} opacity=".045" />
                <text x={W - Rt - 4} y={Y(a) + 13} textAnchor="end" fontSize="10.5" fontWeight="600" fill={textC} opacity=".75">{name}</text>
              </g>
            ))}
            {months.map((m, i) => i % step === 0 && (
              <text key={m.getTime()} x={X(m.getTime())} y={H - 8} textAnchor="middle" fontSize="11" fill="#8aa194">
                {m.toLocaleDateString("en-IN", { month: "short" })}
              </text>
            ))}
            <line x1={L} x2={W - Rt} y1={Y(REPAIR_LINE)} y2={Y(REPAIR_LINE)} stroke="#b9533a" strokeDasharray="3 5" opacity=".45" />
            <path d={fill} fill={`url(#hg-${segment.id})`} />
            {repairedAt && (
              <g>
                <line x1={X(repairedAt)} x2={X(repairedAt)} y1={T} y2={H - B} stroke="#3f7f5e" strokeWidth="1.5" strokeDasharray="2 3" />
                <g transform={`translate(${X(repairedAt) - 8},${T + 6})`}>
                  <rect x="-68" y="0" width="68" height="20" rx="10" fill="#3f7f5e" />
                  <text x="-34" y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">Repaired</text>
                </g>
              </g>
            )}
            {now > x0 && now < x1 && (
              <g>
                <line x1={X(now)} x2={X(now)} y1={T} y2={H - B} stroke="hsl(var(--foreground))" opacity=".18" />
                <text x={X(now) + 5} y={H - B - 6} fontSize="10.5" fill="#8aa194">today</text>
              </g>
            )}
            {groups.map((g, i) => (
              <path key={i} className="rw-draw" d={path(g)} fill="none" stroke="hsl(var(--primary))" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {forecast && (
              <line x1={forecast.x1} y1={forecast.y1} x2={forecast.x2} y2={forecast.y2}
                stroke={rate < -2 ? "#b9533a" : "#8aa194"} strokeWidth="2" strokeDasharray="5 6" />
            )}
            {hit && (
              <g>
                <circle cx={X(hit)} cy={Y(REPAIR_LINE)} r="5.5" fill="hsl(var(--card))" stroke="#b9533a" strokeWidth="2.5" />
                <text x={X(hit)} y={Y(REPAIR_LINE) + 20} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#b9533a">{fmtDay(hit)}</text>
              </g>
            )}
            {R.map((r, i) => (
              <circle key={r.id} className="rw-pop cursor-pointer" style={{ animationDelay: `${0.25 + i * 0.07}s` }}
                cx={X(t(r.date))} cy={Y(r.score)} r={sel === i ? 9 : 6.5} fill={colorOf(r.score)}
                stroke={sel === i ? "hsl(var(--primary))" : "hsl(var(--card))"} strokeWidth={sel === i ? 3 : 2.5}
                onMouseEnter={() => setHover(i)} onClick={() => setPick(pick === i ? null : i)} />
            ))}
            {sel !== null && R[sel] && (() => {
              const r = R[sel], cx = X(t(r.date)), cy = Y(r.score);
              const bw = 190, bx = Math.min(Math.max(cx - bw / 2, L), W - Rt - bw), by = cy > 120 ? cy - 72 : cy + 16;
              return (
                <g pointerEvents="none">
                  <rect x={bx} y={by} width={bw} height="56" rx="12" fill="hsl(var(--primary))" />
                  <text x={bx + 12} y={by + 22} fontSize="15" fontWeight="700" fill="#fff">{Math.round(r.score)}/100</text>
                  <text x={bx + 12} y={by + 39} fontSize="11.5" fill="#e4ede6">{fmtDate(r.date)} · {r.reporter}</text>
                  <text x={bx + 12} y={by + 52} fontSize="10.5" fill="#c9d8cd">
                    {Object.keys(r.damage || {}).map(damageName).join(", ").slice(0, 34) || "No damage"}
                  </text>
                </g>
              );
            })()}
          </svg>

          <div className="mt-4 grid grid-cols-2 border-t border-border sm:grid-cols-4">
            <Fact label={repairedAt ? "Change since repair" : "Change"} value={`${diff > 0 ? "+" : ""}${diff} points`}
              color={diff < 0 ? "#b9533a" : "#3f7f5e"} />
            <Fact label="Rate" value={typeof rate === "number" ? `${rate > 0 ? "+" : ""}${rate.toFixed(1)} / month` : "–"} />
            <Fact label="Needs repair" value={repairText(segment)}
              color={last.score < REPAIR_LINE || (segment.forecast_date && new Date(segment.forecast_date) - now < 70 * DAY) ? "#b9533a" : undefined} />
            <Fact label="Reliability" value={segment.reliability} />
          </div>
          {typeof rate !== "number" && (
            <p className="mt-3 text-[12.5px] text-muted-foreground">
              A trend needs at least 3 reports on 2 or more days. {segment.trend_reports} so far{repairedAt ? " since the repair" : ""}.
            </p>
          )}
        </div>

        <div className="max-h-[470px] overflow-auto pr-1">
          <div className="sticky top-0 z-[1] flex justify-between bg-card pb-1.5 text-[13px] font-semibold text-muted-foreground">
            <span>Every report</span><span>score</span>
          </div>
          {[...R].map((r, i) => [r, i]).reverse().map(([r, i]) => {
            const prev = R[i - 1];
            const d = prev ? Math.round(r.score - prev.score) : null;
            const img = r.annotated_image_url || r.image_url;
            return (
              <button type="button" key={r.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                onClick={() => setPick(pick === i ? null : i)}
                className={`grid w-full grid-cols-[64px_1fr_auto] items-center gap-3 rounded-2xl p-2.5 text-left transition-colors hover:bg-primary/5 ${sel === i ? "bg-primary/5" : ""}`}>
                {img ? <img src={img} alt="" loading="lazy" className="h-12 w-16 rounded-[10px] object-cover" />
                     : <span className="h-12 w-16 rounded-[10px] bg-muted" />}
                <span>
                  <b className="block text-sm">{fmtDate(r.date)}</b>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{r.reporter}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    {Object.entries(r.damage || {}).length
                      ? Object.entries(r.damage).map(([k, n]) => (
                          <span key={k} className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold">{damageName(k)}{n > 1 ? ` ×${n}` : ""}</span>))
                      : <span className="rounded-full bg-secondary px-2 py-0.5 text-[10.5px] font-semibold">No damage</span>}
                  </span>
                </span>
                <span className="text-right text-lg font-semibold" style={{ color: colorOf(r.score) }}>
                  {Math.round(r.score)}
                  {d !== null && <small className="block text-[11.5px] font-semibold" style={{ color: d < 0 ? "#b9533a" : "#3f7f5e" }}>{d > 0 ? "+" : ""}{d}</small>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Fact({ label, value, color }) {
  return (
    <div className="pt-3.5">
      <span className="text-[12.5px] text-muted-foreground">{label}</span>
      <b className="mt-0.5 block text-lg font-semibold" style={color ? { color } : undefined}>{value}</b>
    </div>
  );
}
