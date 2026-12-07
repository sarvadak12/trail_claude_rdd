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

const toAngle = (score) => -90 + (score / 100) * 180;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Road condition meter: a semicircle split into the four quality bands with a needle.
 * When a score arrives the needle sweeps the whole dial (like a car gauge testing itself),
 * swings back and settles on the score with a small overshoot, then keeps a gentle live
 * tremble. The number counts up with it and the band under the needle lights up.
 * Everything is static when the user prefers reduced motion.
 */
export default function ConditionMeter({ score, category = null, className = "" }) {
  const reduce = useReducedMotion();
  const value = Math.max(0, Math.min(100, Number(score) || 0));
  const band = bandFor(value);
  const [needle, setNeedle] = useState(reduce ? value : 0); // where the needle points, 0..100
  const [shown, setShown] = useState(reduce ? value : 0); // number under the dial
  const [settled, setSettled] = useState(Boolean(reduce));

  useEffect(() => {
    if (reduce) {
      setNeedle(value);
      setShown(value);
      setSettled(true);
      return undefined;
    }
    setSettled(false);
    const SWEEP = 700; // 0 -> 100
    const SETTLE = 1300; // 100 -> score, damped overshoot
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = now - start;
      if (t < SWEEP) {
        setNeedle(100 * easeInOut(t / SWEEP));
        setShown(0);
      } else if (t < SWEEP + SETTLE) {
        const p = (t - SWEEP) / SETTLE;
        // damped spring from 100 down to the score: overshoots a little, then settles
        const spring = 1 - Math.exp(-6 * p) * Math.cos(9 * p);
        setNeedle(100 + (value - 100) * spring);
        setShown(value * (1 - Math.pow(1 - p, 3)));
      } else {
        setShown(value); // React skips these when nothing changed
        setSettled(true);
        // idle: a small, irregular tremble around the score (about +-1 point)
        const s = (t - SWEEP - SETTLE) / 1000;
        setNeedle(value + 0.7 * Math.sin(s * 2.3) + 0.35 * Math.sin(s * 5.9 + 1.3));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduce]);

  const angle = toAngle(Math.max(0, Math.min(100, needle)));
  const live = bandFor(Math.max(0, Math.min(100, needle))); // band under the needle right now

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
          const isCurrent = b.label === live.label;
          return (
            <g key={b.label}>
              <path
                d={`M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}`}
                stroke={b.color}
                strokeWidth={isCurrent ? 22 : 18}
                strokeOpacity={isCurrent ? 1 : 0.5}
                fill="none"
                style={{ transition: "stroke-width 200ms, stroke-opacity 200ms" }}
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
          }}
        >
          <line x1={CX} y1={CY} x2={CX} y2={48} stroke="hsl(var(--primary))" strokeWidth="4" strokeLinecap="round" />
          <circle cx={CX} cy={CY} r="9" fill="hsl(var(--primary))" />
        </g>
      </svg>
      <figcaption className="mt-1 text-center">
        <span className="text-4xl font-bold tracking-tight" style={{ color: band.color }}>
          {settled ? value.toFixed(1).replace(/\.0$/, "") : Math.round(shown)}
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
