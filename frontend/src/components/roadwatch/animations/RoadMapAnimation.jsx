import { motion, useReducedMotion } from "framer-motion";

const LOOP = 5.6;

const PINS = [
  { left: "35%", top: "78%", at: 0.3 },
  { left: "62%", top: "41%", at: 0.6 },
];

export default function RoadMapAnimation({ active = false }) {
  const reduce = useReducedMotion();
  const duration = active ? LOOP * 0.7 : LOOP;

  return (
    <div className="relative h-full w-full overflow-hidden" aria-hidden="true">
      <svg
        viewBox="0 0 240 140"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        fill="none"
      >
        <path
          d="M-10 110 H84 L150 58 H250"
          className="text-primary/15"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <motion.path
          d="M-10 110 H84 L150 58 H250"
          className="text-primary"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={reduce ? { pathLength: 1 } : { pathLength: [0, 1, 1], opacity: [1, 1, 0.35] }}
          transition={
            reduce ? { duration: 0 } : { duration, times: [0, 0.55, 1], repeat: Infinity, ease: "easeInOut" }
          }
        />
      </svg>

      {PINS.map((pin, index) => (
        <motion.div
          key={pin.left}
          className="absolute"
          style={{ left: pin.left, top: pin.top }}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={reduce ? { opacity: 1, scale: 1 } : { opacity: [0, 1, 1, 1], scale: [0.6, 1.05, 1, 1] }}
          transition={
            reduce
              ? { duration: 0 }
              : { duration, times: [0, pin.at, pin.at + 0.1, 1], repeat: Infinity, ease: [0.22, 1, 0.36, 1] }
          }
        >
          <span
            className={`block h-2.5 w-2.5 rounded-full ring-2 ring-hero-foreground ${
              index === 0 ? "bg-primary" : "bg-secondary"
            }`}
          />
          {index === 0 ? (
            <motion.span
              className="absolute inset-0 rounded-full border border-primary/60"
              animate={reduce ? { opacity: 0.35, scale: 1.5 } : { scale: [1, 2.8], opacity: [0.7, 0] }}
              transition={
                reduce ? { duration: 0 } : { duration: active ? 1.5 : 2.2, repeat: Infinity, ease: "easeOut" }
              }
            />
          ) : null}
        </motion.div>
      ))}
    </div>
  );
}