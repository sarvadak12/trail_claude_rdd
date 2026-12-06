import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import RoadPulseLine from "@/components/roadwatch/RoadPulseLine";
import CarGlyph from "@/components/roadwatch/CarGlyph";

/* Shared video hero — same look as the Reports page.
   Props: label, title, description, video, withCars, children (filters etc.) */
export default function PageHero({
  label,
  title,
  description,
  video = "/Deterioration_tracking_bg.mp4",
  withCars = false,
  children,
}) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const [videoErr, setVideoErr] = useState(false);

  useEffect(() => {
    ref.current?.play?.().catch(() => setVideoErr(true));
  }, []);

  const ease = [0.22, 1, 0.36, 1];

  return (
    <div className="relative overflow-hidden bg-primary" style={{ minHeight: 400 }}>
      {!videoErr ? (
        <motion.video
          ref={ref}
          src={video}
          autoPlay
          muted
          loop
          playsInline
          onError={() => setVideoErr(true)}
          className="absolute inset-0 h-full w-full object-cover"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 1.4 }}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(135deg, hsl(151 32% 14%) 0%, hsl(151 32% 22%) 55%, hsl(49 62% 28%) 100%)",
          }}
          aria-hidden="true"
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, rgba(10,28,18,.78) 0%, rgba(10,28,18,.55) 45%, rgba(10,28,18,.85) 100%)",
        }}
        aria-hidden="true"
      />

      {/* moving road: dashes + optional cars */}
      <div className="absolute inset-x-0 bottom-0 h-[26px] overflow-hidden" aria-hidden="true">
        <div className="absolute inset-x-0 bottom-0 h-[14px] bg-black/45" />
        <div
          className="absolute inset-x-0 bottom-[5px] h-[3px]"
          style={{
            background:
              "repeating-linear-gradient(90deg, hsl(var(--secondary)) 0px, hsl(var(--secondary)) 32px, transparent 32px, transparent 56px)",
            animation: reduce ? "none" : "pageHeroDash 1.6s linear infinite",
          }}
        />
        {withCars && !reduce
          ? [
              { d: 11, delay: 0, w: 44, o: 0.95 },
              { d: 16, delay: 5, w: 36, o: 0.75 },
            ].map((c, i) => (
              <motion.div
                key={i}
                className="absolute bottom-[8px] text-secondary"
                style={{ opacity: c.o }}
                animate={{ left: ["-10%", "108%"] }}
                transition={{ duration: c.d, repeat: Infinity, ease: "linear", delay: c.delay }}
              >
                <CarGlyph style={{ width: c.w }} />
              </motion.div>
            ))
          : null}
        <style>{`@keyframes pageHeroDash{from{transform:translateX(0)}to{transform:translateX(-56px)}}`}</style>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-16 pt-36 sm:px-8 lg:px-[60px] lg:pt-44">
        <motion.div
          className="flex items-center gap-3 text-secondary"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease }}
        >
          <RoadPulseLine />
          <p className="text-sm font-semibold">{label}</p>
        </motion.div>
        <motion.h1
          className="mt-5 max-w-3xl text-4xl font-medium leading-[1.04] tracking-[-.04em] text-white sm:text-5xl lg:text-6xl"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08, ease }}
        >
          {title}
        </motion.h1>
        {description ? (
          <motion.p
            className="mt-4 max-w-2xl text-base leading-relaxed text-white/70"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.15, ease }}
          >
            {description}
          </motion.p>
        ) : null}
        {children ? (
          <motion.div
            className="mt-9"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.22, ease }}
          >
            {children}
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}
