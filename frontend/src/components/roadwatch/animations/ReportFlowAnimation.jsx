import useLoop from "@/components/roadwatch/animations/useLoop";
import { CONDITION_BANDS } from "@/components/roadwatch/ConditionMeter";

// Sample reports (illustrative only). `box` is the detection box on the thumbnail, in %.
const REPORTS = [
  { type: "Pothole", severity: "High severity", place: "Station Road", score: 46, kind: "pothole", box: [22, 34, 56, 40] },
  { type: "Alligator crack", severity: "High severity", place: "Ring Road", score: 58, kind: "alligator", box: [18, 22, 62, 56] },
  { type: "Transverse crack", severity: "Medium severity", place: "Market Street", score: 72, kind: "transverse", box: [8, 44, 84, 20] },
];
const STEPS = 10; // ticks per report
const START_COUNT = 126;

const bandOf = (score) => [...CONDITION_BANDS].reverse().find((b) => score >= b.from) || CONDITION_BANDS[0];

function Asphalt({ kind }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <defs>
        <pattern id="rw-grain" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill="#5b6560" />
          <circle cx="1.5" cy="2" r=".7" fill="#7d8781" />
          <circle cx="4.5" cy="4.5" r=".5" fill="#48524d" />
        </pattern>
        <radialGradient id="rw-hole" cx="50%" cy="42%" r="60%">
          <stop offset="0" stopColor="#1f2723" />
          <stop offset="1" stopColor="#3b4641" />
        </radialGradient>
      </defs>
      <rect width="100" height="100" fill="url(#rw-grain)" />
      <path d="M0 88h100" stroke="#e8e2cf" strokeWidth="2.5" strokeDasharray="10 8" opacity=".8" />
      {kind === "pothole" ? (
        <path d="M26 52c2-10 18-14 30-12 14 2 20 10 16 18-4 8-20 10-32 7-10-2-15-7-14-13z" fill="url(#rw-hole)" />
      ) : null}
      {kind === "alligator" ? (
        <path d="M24 30l12 6 12-4 12 8 14-2M28 46l10-6 10 8 12-4 12 6M26 62l12-4 10 6 14-4 10 4M36 36l2 10-2 12M48 32v12l-2 14M62 40l-2 10 2 10" stroke="#232b27" strokeWidth="1.6" fill="none" />
      ) : null}
      {kind === "transverse" ? (
        <path d="M10 54l14-3 12 4 16-2 14 3 12-2 12 3" stroke="#232b27" strokeWidth="1.8" fill="none" />
      ) : null}
    </svg>
  );
}

/**
 * Road Reports card: a report being created. A photo is scanned, the damage is boxed,
 * the report fills in, it is saved, then it is filed onto the stack and the count goes up.
 */
export default function ReportFlowAnimation({ active = false }) {
  const { tick, reduce } = useLoop(560, { active });
  const round = reduce ? 0 : Math.floor(tick / STEPS);
  const step = reduce ? 7 : tick % STEPS;
  const report = REPORTS[round % REPORTS.length];
  const band = bandOf(report.score);
  const count = START_COUNT + round + (step >= 8 ? 1 : 0);
  const filing = step >= 8;                 // card slides onto the stack
  const at = (n) => step >= n;              // has the animation reached step n?
  const reveal = (n) => ({ opacity: at(n) ? 1 : 0, transform: at(n) ? "none" : "translateY(4px)", transition: "opacity 300ms ease, transform 300ms ease" });

  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* filed reports behind */}
      <div className="absolute left-[82px] right-[10px] top-[16px] h-[102px] rotate-[3deg] rounded-[12px] bg-hero-foreground/50" />
      <div className="absolute left-[80px] right-[12px] top-[14px] h-[104px] rotate-[1.5deg] rounded-[12px] bg-hero-foreground/70" />

      {/* counter */}
      <div className="absolute left-3 top-3 flex h-[108px] w-[58px] flex-col justify-end pb-1 text-primary">
        <span key={count} className="text-[22px] font-semibold leading-none tracking-tight" style={{ animation: at(8) && !reduce ? "rw-pop 300ms ease" : undefined }}>
          {count}
        </span>
        <span className="mt-1 text-[10px] leading-tight text-primary/60">reports filed</span>
      </div>

      {/* the report being created */}
      <div
        key={round}
        className="absolute left-[76px] right-3 top-3 flex h-[108px] gap-3 rounded-[12px] border border-primary/10 bg-hero-foreground p-2.5 shadow-[0_10px_24px_-14px_hsl(var(--primary)/0.55)]"
        style={{
          transform: filing ? "translate(14px, -6px) rotate(2deg) scale(.96)" : "none",
          opacity: step >= 9 ? 0 : 1,
          transition: "transform 500ms cubic-bezier(.22,1,.36,1), opacity 400ms ease",
          animation: reduce ? undefined : "rw-feed-in 500ms cubic-bezier(.22,1,.36,1)",
        }}
      >
        {/* photo with scan + detection box */}
        <div className="relative h-full w-[42%] shrink-0 overflow-hidden rounded-[8px]">
          <Asphalt kind={report.kind} />
          {!reduce && step >= 1 && step <= 2 ? (
            <div className="absolute inset-x-0 h-[3px] bg-white/80 shadow-[0_0_10px_2px_rgba(255,255,255,.6)]" style={{ animation: "rw-scan 1.1s linear" }} />
          ) : null}
          <div
            className="absolute rounded-[3px] border-2"
            style={{
              left: `${report.box[0]}%`, top: `${report.box[1]}%`, width: `${report.box[2]}%`, height: `${report.box[3]}%`,
              borderColor: band.color,
              opacity: at(3) ? 1 : 0,
              transform: at(3) ? "scale(1)" : "scale(1.25)",
              transition: "opacity 250ms ease, transform 350ms cubic-bezier(.22,1,.36,1)",
            }}
          />
        </div>

        {/* report fields */}
        <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
          <div style={reveal(4)}>
            <p className="truncate text-[12px] font-semibold leading-tight text-primary">{report.type}</p>
            <p className="text-[10px] text-primary/60">{report.severity}</p>
          </div>
          <div style={reveal(5)}>
            <div className="flex items-baseline justify-between text-[10px] text-primary/60">
              <span>Condition</span>
              <span className="font-bold" style={{ color: band.color }}>{report.score} {band.label}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-primary/10">
              <div className="h-full rounded-full" style={{ width: at(5) ? `${report.score}%` : "0%", background: band.color, transition: "width 600ms cubic-bezier(.22,1,.36,1)" }} />
            </div>
          </div>
          <p className="flex items-center gap-1 truncate text-[10px] text-primary/70" style={reveal(6)}>
            <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M12 21s6-5.2 6-10.5a6 6 0 1 0-12 0C6 15.8 12 21 12 21z" /><circle cx="12" cy="10.5" r="2" /></svg>
            {report.place}
          </p>
          <p className="flex items-center gap-1 text-[10px] font-semibold text-[#15803d]" style={reveal(7)}>
            <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            Report saved
          </p>
        </div>
      </div>
    </div>
  );
}
