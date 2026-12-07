import { useEffect, useState } from "react";

// Stages for the two scans. The page keeps each scan up for at least 3 s (MIN_SCAN_MS in
// pages/Upload.jsx), so every stage is seen even when the work finishes sooner.
const MODES = {
  locate: [
    { at: 0, label: "Loading the photo", short: "Load" },
    { at: 600, label: "Checking the photo for GPS data", short: "GPS data" },
    { at: 1300, label: "Reading the coordinates printed on the photo", short: "Printed text" },
    { at: 2200, label: "Filling in the location", short: "Location" },
  ],
  analyze: [
    { at: 0, label: "Preparing the photo", short: "Prepare" },
    { at: 700, label: "Scanning the road surface", short: "Scan" },
    { at: 1500, label: "Detecting potholes and cracks", short: "Detect" },
    { at: 2300, label: "Grading severity and scoring the road", short: "Score" },
  ],
};

const GRID_STYLE = {
  backgroundImage:
    "linear-gradient(hsl(var(--hero-foreground) / 0.18) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--hero-foreground) / 0.18) 1px, transparent 1px)",
  backgroundSize: "32px 32px",
};

/** Overlay drawn on the photo while its location is read (`locate`) or while it is analysed (`analyze`). */
export default function RoadScanAnimation({ mode = "analyze" }) {
  const STAGES = MODES[mode] || MODES.analyze;
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const id = window.setInterval(() => setElapsed(performance.now() - start), 100);
    return () => window.clearInterval(id);
  }, []);

  const stageIndex = STAGES.reduce((current, stage, index) => (elapsed >= stage.at ? index : current), 0);
  // Eases towards 96 % and waits there until the result arrives.
  const progress = Math.min(96, 100 * (1 - Math.exp(-elapsed / 1300)));

  return (
    <div className="absolute inset-0 overflow-hidden rounded-[24px]" aria-hidden="true">
      <div className="absolute inset-0 bg-[#0f1f18]/45" />
      <div className="absolute inset-0" style={GRID_STYLE} />

      {/* sweeping scan band with a bright leading edge */}
      <div className="rw-scan-band absolute inset-x-0 h-[38%]">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[#7ee2a8]/10 to-[#7ee2a8]/30" />
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-[#b7f5cf] shadow-[0_0_18px_4px_rgba(126,226,168,.65)]" />
      </div>

      {/* viewfinder corners */}
      {["left-4 top-4 border-l-2 border-t-2 rounded-tl-[10px]", "right-4 top-4 border-r-2 border-t-2 rounded-tr-[10px]",
        "left-4 bottom-[92px] border-l-2 border-b-2 rounded-bl-[10px]", "right-4 bottom-[92px] border-r-2 border-b-2 rounded-br-[10px]"].map((pos) => (
        <span key={pos} className={`absolute h-7 w-7 border-[#b7f5cf]/80 ${pos}`} />
      ))}

      {/* status panel */}
      <div className="absolute inset-x-0 bottom-0 bg-[#0f1f18]/80 px-5 py-4 text-hero-foreground backdrop-blur-md">
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="flex items-center gap-2.5 font-medium">
            <span className="relative flex h-2.5 w-2.5">
              <span className="rw-ping absolute inline-flex h-full w-full rounded-full bg-[#7ee2a8]" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#7ee2a8]" />
            </span>
            <span key={stageIndex} style={{ animation: "rw-pop 300ms ease" }}>{STAGES[stageIndex].label}…</span>
          </span>
          <span className="tabular-nums text-hero-foreground/70">{Math.round(progress)}%</span>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-hero-foreground/15">
          <div className="h-full rounded-full bg-[#7ee2a8] transition-[width] duration-150 ease-linear" style={{ width: `${progress}%` }} />
        </div>
        <ol className="mt-3 hidden gap-4 text-[11px] text-hero-foreground/55 sm:flex">
          {STAGES.map((stage, index) => (
            <li key={stage.label} className={`flex items-center gap-1.5 ${index <= stageIndex ? "text-hero-foreground/90" : ""}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${index < stageIndex ? "bg-[#7ee2a8]" : index === stageIndex ? "bg-hero-foreground" : "bg-hero-foreground/30"}`} />
              {stage.short}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
