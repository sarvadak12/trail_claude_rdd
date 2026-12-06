import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

// Bands match backend/scoring.py CATEGORIES (lower bound inclusive).
export const CONDITION_BANDS = [
  { from: 0, to: 40, label: "Critical", color: "#ef4444" },
  { from: 40, to: 60, label: "Poor", color: "#f97316" },
  { from: 60, to: 80, label: "Fair", color: "#eab308" },
  { from: 80, to: 100, label: "Good", color: "#22c55e" },
];

const CX = 150;
const CY = 150;
const R = 128;

// Point on the semicircle for a score 0..100 (0 = left end, 100 = right end).
function point(score, radius) {
  const angle = Math.PI * (1 - score / 100);
  return [CX + radius * Math.cos(angle), CY - radius * Math.sin(angle)];
}

function bandFor(score) {
  return [...CONDITION_BANDS].reverse().find((b) => score >= b.from) || CONDITION_BANDS[0];
}

/**
 * Road condition meter: a semicircle split into the four quality bands with a needle.
 * When a new score arrives the needle swings to it and the number counts up
 * (instant when the user prefers reduced motion).
 */
export default function ConditionMeter({ score, category = null, className = "" }) {
  const reduce = useReducedMotion();
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  const band = bandFor(value);
  const [shown, setShown] = useState(reduce ? value : 0);
  const [angle, setAngle] = useState(reduce ? -90 + (value / 100) * 180 : -90);

  useEffect(() => {
    const target = -90 + (value / 100) * 180;
    if (reduce) {
      setShown(value);
      setAngle(target);
      return undefined;
    }
    setAngle(-90);
    setShown(0);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setAngle(target)); // next frame so the swing animates
    });
    const start = performance.now();
    const duration = 1400;
    let counter;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) counter = requestAnimationFrame(tick);
    };
    counter = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(counter);
    };
  }, [value, reduce]);

  const label = category || band.label;

  return (
    <figure className={`mx-auto w-full max-w-[300px] ${className}`}>
      <svg
        viewBox="-30 -20 360 182"
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Road condition ${value} out of 100, ${label}`}
      >
        {CONDITION_BANDS.map((b) => {
          const [x1, y1] = point(b.from + 0.6, R);
          const [x2, y2] = point(b.to - 0.6, R);
          const mid = (b.from + b.to) / 2;
          const [lx, ly] = point(mid, R + 18);   // labels sit outside the arc, clear of the needle
          const anchor = mid < 40 ? "end" : mid > 60 ? "start" : "middle";
          const isCurrent = b.label === band.label;
          return (
            <g key={b.label}>
              <path
                d={`M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}`}
                stroke={b.color}
                strokeWidth={isCurrent ? 22 : 18}
                strokeOpacity={isCurrent ? 1 : 0.55}
                fill="none"
              />
              <text
                x={lx}
                y={ly}
                textAnchor={anchor}
                fontSize="10"
                fontWeight={isCurrent ? 700 : 500}
                fill="hsl(var(--muted-foreground))"
              >
                {b.label}
              </text>
            </g>
          );
        })}
        <g
          style={{
            transform: `rotate(${angle}deg)`,
            transformOrigin: `${CX}px ${CY}px`,
            transition: reduce ? "none" : "transform 1.4s cubic-bezier(.22,1,.36,1)",
          }}
        >
          <line x1={CX} y1={CY} x2={CX} y2={48} stroke="hsl(var(--primary))" strokeWidth="4" strokeLinecap="round" />
          <circle cx={CX} cy={CY} r="9" fill="hsl(var(--primary))" />
        </g>
      </svg>
      <figcaption className="mt-1 text-center">
        <span className="text-4xl font-bold tracking-tight" style={{ color: band.color }}>
          {shown >= value ? value.toFixed(1).replace(/\.0$/, "") : Math.round(shown)}
        </span>
        <span className="text-sm text-muted-foreground"> / 100</span>
        <span
          className="mx-auto mt-2 block w-fit rounded-full px-3 py-1 text-sm font-semibold text-white"
          style={{ background: band.color }}
        >
          {label}
        </span>
      </figcaption>
    </figure>
  );
}
