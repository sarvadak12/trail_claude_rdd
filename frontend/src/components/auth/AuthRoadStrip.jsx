/**
 * AuthRoadStrip
 * Multi-car road animation reusing the project's existing CSS classes
 * (.road-asphalt, .road-dashes, CarGlyph) and motion library.
 */
import { motion, useReducedMotion } from "framer-motion";
import CarGlyph from "@/components/roadwatch/CarGlyph";

const MASK = "linear-gradient(90deg, transparent, black 8%, black 92%, transparent)";

/* Each car: start%, end%, duration (s), vertical offset from road centre */
const CARS = [
  { start: "-18%", end: "115%", duration: 11, yOff: 0,    size: "h-5 w-12",    delay: 0   },
  { start: "-18%", end: "115%", duration: 17, yOff: -2,   size: "h-4 w-10",    delay: 4.5 },
  { start: "-18%", end: "115%", duration: 13, yOff: 1.5,  size: "h-[18px] w-9",delay: 8   },
];

export default function AuthRoadStrip({ className = "" }) {
  const reduce = useReducedMotion();

  return (
    <div className={`pointer-events-none select-none ${className}`} aria-hidden="true">
      <div
        className="relative h-14 overflow-hidden sm:h-16"
        style={{ maskImage: MASK, WebkitMaskImage: MASK }}
      >
        {/* asphalt bed */}
        <div className="road-asphalt absolute inset-x-0 bottom-0 h-[60%]" />
        {/* kerb line */}
        <div className="absolute inset-x-0 bottom-[60%] h-px bg-white/20" />
        {/* scrolling centre dashes */}
        <div className="road-dashes absolute inset-x-0 bottom-[16%] h-[3px] text-white/45" />

        {/* multiple cars */}
        {CARS.map((car, i) => (
          <motion.div
            key={i}
            className="absolute text-white"
            style={{ bottom: `calc(22% + ${car.yOff}px)` }}
            initial={{ left: car.start }}
            animate={
              reduce
                ? { left: "44%" }
                : { left: [car.start, car.end] }
            }
            transition={
              reduce
                ? { duration: 0 }
                : {
                    duration: car.duration,
                    repeat: Infinity,
                    ease: "linear",
                    delay: car.delay,
                    repeatDelay: 0,
                  }
            }
          >
            {/* subtle bounce */}
            <motion.div
              className="relative"
              animate={reduce ? {} : { y: [0, -1, 0, 0.8, 0] }}
              transition={{ duration: 1.8 + i * 0.3, repeat: Infinity, ease: "easeInOut" }}
            >
              <CarGlyph className={car.size} />
              <span
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/20 blur-[2px]"
                style={{ width: "70%", height: 4 }}
              />
            </motion.div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
