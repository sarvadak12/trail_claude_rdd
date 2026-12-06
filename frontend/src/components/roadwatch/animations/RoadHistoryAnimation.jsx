import { motion, useReducedMotion } from "framer-motion";

const LOOP = 6.2;
const DOTS = [0, 1, 2, 3];

export default function RoadHistoryAnimation({ active = false }) {
  const reduce = useReducedMotion();
  const duration = active ? LOOP * 0.7 : LOOP;

  return (
    <div className="relative flex h-full w-full flex-col justify-center gap-5 px-5" aria-hidden="true">
      <div className="relative">
        <div className="h-px w-full bg-primary/20" />
        <motion.div
          className="absolute left-0 top-0 h-px bg-primary"
          initial={{ width: "0%" }}
          animate={reduce ? { width: "100%" } : { width: ["0%", "100%"] }}
          transition={reduce ? { duration: 0 } : { duration, repeat: Infinity, ease: "linear" }}
        />
        <div className="absolute inset-x-0 top-0 flex -translate-y-1/2 items-center justify-between">
          {DOTS.map((dot, index) => (
            <motion.span
              key={dot}
              className={`h-2.5 w-2.5 rounded-full ${index === DOTS.length - 1 ? "bg-secondary" : "bg-primary"}`}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={reduce ? { opacity: 1, scale: 1 } : { opacity: [0, 1, 1, 1], scale: [0.5, 1, 1, 1] }}
              transition={
                reduce
                  ? { duration: 0 }
                  : {
                      duration,
                      times: [index * 0.18, index * 0.18 + 0.1, 0.94, 1],
                      repeat: Infinity,
                      ease: "easeOut",
                    }
              }
            />
          ))}
        </div>
      </div>

      <svg
        viewBox="0 0 240 60"
        preserveAspectRatio="none"
        className="h-12 w-full text-primary"
        fill="none"
      >
        <motion.path
          d="M2 48 C 44 22, 76 52, 118 30 S 196 10, 238 24"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={reduce ? { pathLength: 1 } : { pathLength: [0, 1] }}
          transition={reduce ? { duration: 0 } : { duration, repeat: Infinity, ease: "easeInOut" }}
        />
      </svg>
    </div>
  );
}