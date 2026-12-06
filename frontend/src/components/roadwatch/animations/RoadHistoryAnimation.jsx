import useLoop from "@/components/roadwatch/animations/useLoop";
import { CONDITION_BANDS } from "@/components/roadwatch/ConditionMeter";

// Sample road history (illustrative only): condition score each month.
const SCORES = [90, 86, 79, 71, 60, 47];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const X0 = 22, X1 = 326, TOP = 10, BOTTOM = 110, MIN = 30, MAX = 100;
const xOf = (i) => X0 + (i * (X1 - X0)) / (SCORES.length - 1);
const yOf = (s) => TOP + ((MAX - s) / (MAX - MIN)) * (BOTTOM - TOP);
const bandOf = (score) => [...CONDITION_BANDS].reverse().find((b) => score >= b.from) || CONDITION_BANDS[0];

const POINTS = SCORES.map((s, i) => [xOf(i), yOf(s)]);
const SEG = POINTS.slice(1).map(([x, y], i) => Math.hypot(x - POINTS[i][0], y - POINTS[i][1]));
const TOTAL = SEG.reduce((a, b) => a + b, 0);
const UPTO = POINTS.map((_, i) => SEG.slice(0, i).reduce((a, b) => a + b, 0));
const HOLD = 4; // extra ticks to hold the finished chart before restarting

/** Road History card: a condition chart drawing itself month by month against the quality bands. */
export default function RoadHistoryAnimation({ active = false }) {
  const { tick, reduce } = useLoop(520, { active });
  const cycle = SCORES.length + HOLD;
  const step = reduce ? cycle - 1 : tick % cycle;
  const shown = Math.min(step + 1, SCORES.length);
  const restarting = step === 0;
  const done = shown === SCORES.length;
  const drop = SCORES[0] - SCORES[SCORES.length - 1];

  return (
    <svg viewBox="0 0 400 140" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {/* quality bands, same cut-offs as the scoring */}
      {CONDITION_BANDS.map((b) => {
        const y1 = yOf(Math.min(b.to, MAX));
        const y2 = yOf(Math.max(b.from, MIN));
        if (y2 <= y1) return null;
        return (
          <g key={b.label}>
            <rect x={X0 - 8} y={y1} width={X1 - X0 + 16} height={y2 - y1} fill={b.color} fillOpacity=".09" />
            <text x={X1 + 14} y={(y1 + y2) / 2 + 4} fontSize="11.5" fill={b.color} fontWeight="600" fontFamily="inherit">{b.label}</text>
          </g>
        );
      })}
      {MONTHS.map((m, i) => (
        <text key={m} x={xOf(i)} y="131" fontSize="11" textAnchor="middle" fill="hsl(var(--primary) / 0.55)" fontFamily="inherit">{m}</text>
      ))}

      {/* the line draws one month at a time */}
      <polyline
        points={POINTS.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke="hsl(var(--primary))"
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={TOTAL}
        strokeDashoffset={TOTAL - UPTO[shown - 1]}
        style={{ transition: restarting ? "none" : "stroke-dashoffset 480ms linear" }}
      />
      {POINTS.map(([x, y], i) => {
        const visible = i < shown;
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={i === shown - 1 ? 4.5 : 3.5}
            fill={bandOf(SCORES[i]).color}
            stroke="hsl(var(--hero-foreground))"
            strokeWidth="1.5"
            style={{ opacity: visible ? 1 : 0, transition: restarting ? "none" : "opacity 250ms ease 300ms, r 200ms ease" }}
          />
        );
      })}

      {/* verdict once the chart is complete */}
      <g style={{ opacity: done ? 1 : 0, transition: "opacity 400ms ease" }}>
        <rect x={X1 - 150} y={TOP} width="150" height="22" rx="11" fill="#ef4444" fillOpacity=".12" />
        <text x={X1 - 75} y={TOP + 15} fontSize="12" fontWeight="700" textAnchor="middle" fill="#dc2626" fontFamily="inherit">
          Deteriorating · −{drop} pts
        </text>
      </g>
    </svg>
  );
}
