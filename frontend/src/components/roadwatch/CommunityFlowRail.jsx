import { motion, useReducedMotion } from "framer-motion";

const STEPS = ["Roads", "Reports", "Community", "Monitoring"];

export default function CommunityFlowRail() {
  const reduce = useReducedMotion();

  return (
    <div aria-hidden="true">
      <div className="relative h-px w-full bg-border">
        <motion.span
          className="absolute -top-[3px] h-[7px] w-[7px] rounded-full bg-primary"
          initial={{ left: "0%" }}
          animate={reduce ? { left: "64%" } : { left: ["0%", "100%"] }}
          transition={reduce ? { duration: 0 } : { duration: 7, repeat: Infinity, ease: "linear" }}
        />
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {STEPS.map((step) => (
          <span key={step}>{step}</span>
        ))}
      </div>
    </div>
  );
}