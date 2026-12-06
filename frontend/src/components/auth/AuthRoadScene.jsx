import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ShieldCheck } from "lucide-react";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const ROAD = "M -40 252 C 120 252, 150 152, 280 152 C 410 152, 420 244, 600 244";
const LAP = 9000;
const STEPS = ["Drive", "Detect", "Report", "Monitor"];

export default function AuthRoadScene() {
  const reduce = useReducedMotion();
  const pathRef = useRef(null);
  const carRef = useRef(null);
  const scanRef = useRef(null);
  const detectedRef = useRef(null);
  const pinRef = useRef(null);
  const reportRef = useRef(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const path = pathRef.current;
    if (!path || typeof path.getPointAtLength !== "function") return undefined;

    const fade = (ref, visible) => {
      if (ref.current) ref.current.style.opacity = visible ? "1" : "0";
    };

    if (reduce) {
      const point = path.getPointAtLength(path.getTotalLength() * 0.5);
      if (carRef.current) carRef.current.setAttribute("transform", `translate(${point.x} ${point.y})`);
      fade(detectedRef, true);
      fade(pinRef, true);
      fade(reportRef, true);
      setStep(3);
      return undefined;
    }

    const total = path.getTotalLength();
    let frame;
    let start;

    const apply = (now) => {
      if (start === undefined) start = now;
      const progress = ((now - start) % LAP) / LAP;
      const point = path.getPointAtLength(progress * total);
      const ahead = path.getPointAtLength(Math.min(total, progress * total + 10));
      const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;

      if (carRef.current) {
        carRef.current.setAttribute("transform", `translate(${point.x} ${point.y}) rotate(${angle})`);
      }
      if (scanRef.current) {
        scanRef.current.style.left = `${(point.x / 560) * 100}%`;
        scanRef.current.style.opacity = progress > 0.05 && progress < 0.95 ? "1" : "0";
      }

      fade(detectedRef, progress > 0.4 && progress < 0.58);
      fade(pinRef, progress > 0.54 && progress < 0.92);
      fade(reportRef, progress > 0.66 && progress < 0.94);

      const next = progress < 0.3 ? 0 : progress < 0.52 ? 1 : progress < 0.72 ? 2 : 3;
      setStep((current) => (current === next ? current : next));

      frame = requestAnimationFrame(apply);
    };

    frame = requestAnimationFrame(apply);
    return () => cancelAnimationFrame(frame);
  }, [reduce]);

  return (
    <div className="w-full">
      <div className="relative aspect-[560/360] w-full overflow-hidden rounded-[20px] bg-foreground/25">
          <svg viewBox="0 0 560 360" className="h-full w-full" fill="none" aria-hidden="true">
            <defs>
              <path id="roadwatch-auth-road" ref={pathRef} d={ROAD} />
            </defs>
            <use
              href="#roadwatch-auth-road"
              className="text-hero-foreground/15"
              stroke="currentColor"
              strokeWidth="46"
              strokeLinecap="round"
            />
            <use
              href="#roadwatch-auth-road"
              className="road-dashes-svg text-hero-foreground/55"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <g ref={carRef} transform="translate(280 152)">
              <g className="text-secondary" transform="translate(-20 -7)">
                <CarGlyph className="h-4 w-10" />
              </g>
            </g>
          </svg>

          <div
            ref={scanRef}
            className="pointer-events-none absolute inset-y-0 w-[16%] -translate-x-1/2 bg-gradient-to-r from-transparent via-hero-foreground/12 to-transparent opacity-0 transition-opacity duration-500"
            style={{ left: "0%" }}
            aria-hidden="true"
          >
            <span className="absolute inset-y-0 right-0 w-px bg-hero-foreground/40" />
          </div>

          <div
            ref={detectedRef}
            className="pointer-events-none absolute opacity-0 transition-opacity duration-500"
            style={{ left: "50%", top: "42%" }}
            aria-hidden="true"
          >
            <div className="absolute bottom-0 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
              <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-semibold text-secondary-foreground">
                Detected
              </span>
              <span className="h-6 w-px bg-secondary/50" />
              <span className="h-2 w-2 rounded-full bg-destructive ring-2 ring-hero-foreground/30" />
            </div>
          </div>

          <div
            ref={pinRef}
            className="pointer-events-none absolute opacity-0 transition-opacity duration-500"
            style={{ left: "50%", top: "42%" }}
            aria-hidden="true"
          >
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <span className="block h-3 w-3 rounded-full bg-hero-foreground shadow-sm" />
              <motion.span
                className="absolute inset-0 rounded-full border border-hero-foreground/60"
                animate={reduce ? { opacity: 0.4, scale: 1.6 } : { scale: [1, 2.8], opacity: [0.7, 0] }}
                transition={reduce ? { duration: 0 } : { duration: 2, repeat: Infinity, ease: "easeOut" }}
              />
            </div>
          </div>

          <div
            ref={reportRef}
            className="pointer-events-none absolute opacity-0 transition-opacity duration-500"
            style={{ left: "50%", top: "42%" }}
            aria-hidden="true"
          >
            <div className="absolute bottom-2 left-5 flex items-center gap-2 rounded-full border border-hero-foreground/25 bg-hero-foreground/10 px-3 py-1.5 text-[10px] font-semibold text-hero-foreground">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Reported
            </div>
          </div>
        </div>

      <div className="mt-5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] sm:text-[11px]">
          {STEPS.map((label, index) => (
            <span key={label} className="flex items-center gap-1.5">
              <span
                className={`transition-colors duration-500 ${
                  index === step ? "text-primary-foreground" : "text-primary-foreground/45"
                }`}
              >
                {label}
              </span>
              {index < STEPS.length - 1 ? (
                <ArrowRight className="h-3 w-3 text-primary-foreground/30" aria-hidden="true" />
              ) : null}
            </span>
          ))}
      </div>
    </div>
  );
}