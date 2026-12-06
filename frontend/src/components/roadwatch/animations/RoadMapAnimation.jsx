import useLoop from "@/components/roadwatch/animations/useLoop";
import { CONDITION_BANDS } from "@/components/roadwatch/ConditionMeter";

// Sample locations (illustrative only), in the 400 x 140 drawing space.
// The card can crop up to ~50 units off each side, so pins and the tooltip stay within x 50..350.
const SAFE_L = 52, SAFE_R = 348;
const PINS = [
  { x: 104, y: 98, place: "Station Rd", score: 46 },
  { x: 206, y: 54, place: "Ring Rd", score: 88 },
  { x: 288, y: 98, place: "Market St", score: 31 },
  { x: 326, y: 42, place: "Lake View Rd", score: 67 },
];
const bandOf = (score) => [...CONDITION_BANDS].reverse().find((b) => score >= b.from) || CONDITION_BANDS[0];

function Road({ d, wide = 11 }) {
  return (
    <g>
      <path d={d} stroke="hsl(var(--primary) / 0.22)" strokeWidth={wide + 2} fill="none" strokeLinecap="round" />
      <path d={d} stroke="hsl(var(--hero-foreground))" strokeWidth={wide} fill="none" strokeLinecap="round" />
    </g>
  );
}

/** Road Map card: a street map whose condition-coloured pins are highlighted one after another. */
export default function RoadMapAnimation({ active = false }) {
  const { tick } = useLoop(2200, { active });
  const current = tick % PINS.length;
  const pin = PINS[current];
  const band = bandOf(pin.score);
  const label = `${pin.place} · ${pin.score} ${band.label}`;
  const boxW = label.length * 6.2 + 24;
  const boxX = Math.min(Math.max(pin.x - boxW / 2, SAFE_L), SAFE_R - boxW);
  const boxY = pin.y - 46 < 4 ? pin.y + 12 : pin.y - 46;

  return (
    <svg viewBox="0 0 400 140" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
      {/* city blocks */}
      <g fill="hsl(var(--primary) / 0.05)">
        <rect x="14" y="10" width="120" height="58" rx="6" />
        <rect x="160" y="78" width="96" height="52" rx="6" />
        <rect x="270" y="10" width="54" height="50" rx="6" />
      </g>
      <path d="M0 132c60-12 110-6 160 2s120 6 240-10" fill="none" stroke="hsl(205 60% 70% / .55)" strokeWidth="9" strokeLinecap="round" />
      <Road d="M-10 98H420" />
      <Road d="M146 -10V150" wide={9} />
      <Road d="M150 54C220 54 260 40 410 34" wide={9} />
      <Road d="M262 98V150M262 98L330 -10" wide={7} />

      {PINS.map((p, i) => {
        const b = bandOf(p.score);
        const on = i === current;
        return (
          <g key={p.place} transform={`translate(${p.x} ${p.y})`}>
            {on ? (
              <circle r="10" fill="none" stroke={b.color} strokeWidth="2" style={{ animation: "rw-ripple 1.6s ease-out infinite", transformBox: "fill-box", transformOrigin: "center" }} />
            ) : null}
            <g style={{ transform: on ? "scale(1.18)" : "scale(1)", transition: "transform 300ms ease", transformBox: "fill-box", transformOrigin: "50% 100%" }}>
              <path d="M0 0c-6-8-9-12-9-16a9 9 0 1 1 18 0c0 4-3 8-9 16z" transform="translate(0 0)" fill={b.color} stroke="hsl(var(--hero-foreground))" strokeWidth="1.5" />
              <circle cy="-16" r="3.2" fill="hsl(var(--hero-foreground))" />
            </g>
          </g>
        );
      })}

      {/* tooltip for the highlighted pin */}
      <g key={current} style={{ animation: "rw-pop 400ms cubic-bezier(.22,1,.36,1)" }}>
        <rect x={boxX} y={boxY} width={boxW} height="22" rx="11" fill="hsl(var(--primary))" />
        <circle cx={boxX + 11} cy={boxY + 11} r="3.5" fill={band.color} />
        <text x={boxX + 19} y={boxY + 14.5} fontSize="11" fontWeight="600" fill="hsl(var(--primary-foreground))" fontFamily="inherit">
          {label}
        </text>
      </g>
    </svg>
  );
}
