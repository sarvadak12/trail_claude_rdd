import { motion, useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

export default function RoadPulseLine() {
  const reduce = useReducedMotion();

  return (
    <div className="relative h-8 w-16 overflow-hidden" aria-hidden="true">
      <div className="road-asphalt absolute inset-x-0 bottom-0 h-3" />
      <div className="road-dashes absolute inset-x-0 bottom-[5px] h-0.5 text-primary-foreground/75" />
      <motion.span
        className="absolute bottom-[9px] text-primary-foreground"
        initial={{ left: "-20px" }}
        animate={reduce ? { left: "24px" } : { left: ["-20px", "68px"] }}
        transition={reduce ? { duration: 0 } : { duration: 2.6, repeat: Infinity, ease: "linear" }}
      >
        <CarGlyph className="h-3 w-[26px]" />
      </motion.span>
    </div>
  );
}