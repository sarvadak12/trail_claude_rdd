import { motion, useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const GRID_STYLE = {
  backgroundImage:
    "linear-gradient(hsl(var(--hero-foreground) / 0.3) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--hero-foreground) / 0.3) 1px, transparent 1px)",
  backgroundSize: "36px 36px",
};

export default function RoadScanAnimation({ label = "Scanning road surface" }) {
  const reduce = useReducedMotion();

  return (
    <div className="absolute inset-0 overflow-hidden rounded-[24px]" aria-hidden="true">
      <div className="absolute inset-0 bg-foreground/30 backdrop-blur-[1px]" />
      <div className="absolute inset-0 opacity-40" style={GRID_STYLE} />

      {reduce ? (
        <div className="road-scan-surface absolute inset-x-0 top-1/2 h-24 -translate-y-1/2" />
      ) : (
        <motion.div
          className="road-scan-surface absolute inset-x-0 h-24"
          initial={{ top: "-25%" }}
          animate={{ top: ["-25%", "100%"] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
        />
      )}

      <span className="absolute left-4 top-4 h-6 w-6 rounded-tl-[10px] border-l-2 border-t-2 border-hero-foreground/60" />
      <span className="absolute right-4 top-4 h-6 w-6 rounded-tr-[10px] border-r-2 border-t-2 border-hero-foreground/60" />
      <span className="absolute bottom-16 left-4 h-6 w-6 rounded-bl-[10px] border-b-2 border-l-2 border-hero-foreground/60" />
      <span className="absolute bottom-16 right-4 h-6 w-6 rounded-br-[10px] border-b-2 border-r-2 border-hero-foreground/60" />

      <motion.span
        className="absolute bottom-20 text-hero-foreground"
        initial={{ left: "-18%" }}
        animate={reduce ? { left: "46%" } : { left: ["-18%", "106%"] }}
        transition={reduce ? { duration: 0 } : { duration: 2.8, repeat: Infinity, ease: "linear" }}
      >
        <CarGlyph className="h-5 w-12" />
      </motion.span>

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-foreground/70 px-4 py-4 text-sm font-medium text-hero-foreground backdrop-blur-md">
        <span className="flex items-center gap-1">
          {[0, 1, 2].map((dot) => (
            <motion.span
              key={dot}
              className="h-1.5 w-1.5 rounded-full bg-hero-foreground"
              animate={reduce ? { opacity: 0.7 } : { opacity: [0.25, 1, 0.25] }}
              transition={{ duration: 1, repeat: Infinity, delay: dot * 0.18, ease: "easeInOut" }}
            />
          ))}
        </span>
        {label}
      </div>
    </div>
  );
}