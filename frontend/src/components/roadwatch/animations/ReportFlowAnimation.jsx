import { motion, useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const LOOP = 5.4;

export default function ReportFlowAnimation({ active = false }) {
  const reduce = useReducedMotion();
  const duration = active ? LOOP * 0.68 : LOOP;

  return (
    <div className="relative h-full w-full overflow-hidden" aria-hidden="true">
      <div className="road-asphalt absolute inset-x-0 bottom-0 h-[54%]" />
      <div className="absolute inset-x-0 bottom-[54%] h-px bg-hero-foreground/25" />
      <div className="road-dashes absolute inset-x-0 bottom-[14%] h-[3px] text-hero-foreground/45" />

      <motion.span
        className="absolute bottom-[19%] left-[54%] h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-destructive"
        initial={{ opacity: 0, scale: 0.5 }}
        animate={reduce ? { opacity: 1, scale: 1 } : { opacity: [0, 0, 1, 1, 0.9, 0], scale: [0.5, 0.5, 1, 1, 1, 0.5] }}
        transition={
          reduce
            ? { duration: 0 }
            : { duration, times: [0, 0.26, 0.4, 0.66, 0.88, 1], repeat: Infinity, ease: "easeOut" }
        }
      />

      <motion.div
        className="absolute bottom-[24%] text-hero-foreground"
        initial={{ left: "6%" }}
        animate={reduce ? { left: "50%" } : { left: ["6%", "90%"] }}
        transition={reduce ? { duration: 0 } : { duration, repeat: Infinity, ease: "linear" }}
      >
        <motion.div
          animate={reduce ? {} : { y: [0, -1.2, 0, 0.8, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
        >
          <CarGlyph className="h-4 w-10" />
        </motion.div>
      </motion.div>

      <motion.div
        className="absolute bottom-[58%] left-[54%]"
        initial={{ opacity: 0, y: 6 }}
        animate={reduce ? { opacity: 1, y: 0 } : { opacity: [0, 0, 1, 1, 0], y: [6, 6, 0, 0, -6] }}
        transition={
          reduce
            ? { duration: 0 }
            : { duration, times: [0, 0.42, 0.54, 0.84, 1], repeat: Infinity, ease: [0.22, 1, 0.36, 1] }
        }
      >
        <div className="flex -translate-x-1/2 flex-col items-center">
          <span className="rounded-full bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground">
            Reported
          </span>
          <span className="h-3 w-px bg-primary/40" />
        </div>
      </motion.div>
    </div>
  );
}