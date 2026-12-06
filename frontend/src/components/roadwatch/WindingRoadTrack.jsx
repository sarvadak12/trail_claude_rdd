import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const PATH = "M -60 88 C 140 40, 300 40, 480 88 C 660 136, 820 136, 1000 88 C 1120 52, 1220 60, 1300 88";
const LAP = 24000;

export default function WindingRoadTrack({ className = "" }) {
  const reduce = useReducedMotion();
  const pathRef = useRef(null);
  const carRef = useRef(null);

  useEffect(() => {
    if (reduce) return undefined;
    const path = pathRef.current;
    const car = carRef.current;
    if (!path || !car || typeof path.getPointAtLength !== "function") return undefined;

    const total = path.getTotalLength();
    let frame;
    let start;

    const step = (now) => {
      if (start === undefined) start = now;
      const progress = ((now - start) % LAP) / LAP;
      const point = path.getPointAtLength(progress * total);
      const ahead = path.getPointAtLength(Math.min(total, progress * total + 8));
      const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;
      car.setAttribute("transform", `translate(${point.x} ${point.y}) rotate(${angle})`);
      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduce]);

  return (
    <div className={`pointer-events-none select-none ${className}`} aria-hidden="true">
      <div className="relative aspect-[1240/170] w-full">
        <svg viewBox="0 0 1240 170" className="h-full w-full" fill="none">
          <defs>
            <path id="roadwatch-track-path" ref={pathRef} d={PATH} />
          </defs>
          <use
            href="#roadwatch-track-path"
            className="text-foreground/70"
            stroke="currentColor"
            strokeWidth="30"
            strokeLinecap="round"
          />
          <use
            href="#roadwatch-track-path"
            className="road-dashes-svg text-hero-foreground/55"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <g ref={carRef} transform="translate(480 88)">
            <g className="text-hero-foreground" transform="translate(-22 -8)">
              <CarGlyph className="h-4 w-11" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}