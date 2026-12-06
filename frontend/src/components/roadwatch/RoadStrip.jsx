import { motion, useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const MASK = "linear-gradient(90deg, transparent, black 10%, black 90%, transparent)";

export default function RoadStrip({ className = "" }) {
  const reduce = useReducedMotion();

  return (
    <div className={`pointer-events-none select-none ${className}`} aria-hidden="true">
      <div
        className="relative h-16 overflow-hidden sm:h-20 md:h-24"
        style={{ maskImage: MASK, WebkitMaskImage: MASK }}
      >
        <div className="road-asphalt absolute inset-x-0 bottom-0 h-[58%]" />
        <div className="absolute inset-x-0 bottom-[58%] h-px bg-hero-foreground/25" />
        <div className="road-dashes absolute inset-x-0 bottom-[15%] h-[3px] text-hero-foreground/45" />

        <motion.div
          className="absolute bottom-[24%] text-hero-foreground"
          initial={{ left: "-14%" }}
          animate={reduce ? { left: "44%" } : { left: ["-14%", "112%"] }}
          transition={reduce ? { duration: 0 } : { duration: 13, repeat: Infinity, ease: "linear" }}
        >
          <motion.div
            className="relative"
            animate={reduce ? {} : { y: [0, -1.2, 0, 0.8, 0] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          >
            <CarGlyph className="h-5 w-12 sm:h-6 sm:w-14" />
            <span className="absolute -bottom-1 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-background/25 blur-[2px]" />
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}