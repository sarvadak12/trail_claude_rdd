import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Route } from "lucide-react";
import AuthRoadStrip from "@/components/auth/AuthRoadStrip";

/* ── page-specific content ───────────────────────────────────────────── */
const CONTENT = {
  login: {
    eyebrow:     "Welcome Back to RoadWatch",
    heading:     "Your Journey to\nSafer Roads Continues.",
    description: "Pick up where you left off. Explore road conditions, track reported issues, and stay connected with your community.",
    tagline:     "Together, we can make every journey safer.",
  },
  register: {
    eyebrow:     "Welcome to RoadWatch",
    heading:     "Your Journey Towards\nSafer Roads Starts Here.",
    description: "Join the RoadWatch community, help identify road issues, share reports, and contribute to safer journeys for everyone.",
    tagline:     "Every report brings us one step closer to better roads.",
  },
};

const textVariants = {
  enter: (dir) => ({ opacity: 0, y: dir === "up" ? 18 : -18 }),
  centre: { opacity: 1, y: 0, transition: { duration: 0.52, ease: [0.22, 1, 0.36, 1] } },
  exit:  (dir) => ({ opacity: 0, y: dir === "up" ? -14 : 14, transition: { duration: 0.3 } }),
};

export default function AuthVideoPanel({ mode = "login", direction = "up" }) {
  const reduce   = useReducedMotion();
  const videoRef = useRef(null);
  const [videoErr, setVideoErr] = useState(false);
  const c = CONTENT[mode] ?? CONTENT.login;

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().catch(() => setVideoErr(true));
  }, []);

  return (
    <aside className="relative hidden lg:flex flex-col overflow-hidden bg-primary">

      {/* ── video ── */}
      {!videoErr ? (
        <motion.video
          ref={videoRef}
          //src="https://videos.pexels.com/video-files/1526909/1526909-hd_1920_1080_24fps.mp4"
          src="/road.mp4"
          autoPlay muted loop playsInline
          onError={() => setVideoErr(true)}
          className="absolute inset-0 h-full w-full object-cover"
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduce ? 0 : 1.1 }}
        />
      ) : (
        /* gradient fallback matching primary colour */
        <div
          className="absolute inset-0"
          style={{
            background: "linear-gradient(135deg, hsl(151 32% 18%) 0%, hsl(151 32% 28%) 60%, hsl(49 62% 35%) 100%)",
          }}
          aria-hidden="true"
        />
      )}

      {/* multi-layered overlay for readability */}
      <div
        className="absolute inset-0"
        style={{
          background: "linear-gradient(180deg, rgba(10,30,20,.72) 0%, rgba(10,30,20,.38) 40%, rgba(10,30,20,.65) 80%, rgba(10,30,20,.90) 100%)",
        }}
        aria-hidden="true"
      />

      {/* ── logo ── */}
      <div className="relative z-10 p-8 shrink-0">
        <Link
          to="/"
          className="inline-flex items-center gap-2.5 text-primary-foreground transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground/60 rounded-sm"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-full border border-primary-foreground/40 bg-primary-foreground/10 backdrop-blur-sm">
            <Route className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold tracking-[-0.02em]">RoadWatch</span>
        </Link>
      </div>

      {/* ── animated content — switches on mode change ── */}
      <div className="relative z-10 flex-1 flex flex-col justify-center px-10 pb-6 overflow-hidden">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={mode}
            custom={direction}
            variants={textVariants}
            initial="enter"
            animate="centre"
            exit="exit"
            className="space-y-5"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary-foreground/55">
              {c.eyebrow}
            </p>

            <h2
              className="text-[26px] font-bold leading-[1.2] tracking-[-0.03em] text-white lg:text-[30px]"
              style={{ whiteSpace: "pre-line" }}
            >
              {c.heading}
            </h2>

            <p className="max-w-sm text-sm leading-relaxed text-white/68">
              {c.description}
            </p>

            {/* tagline pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2 text-xs font-medium text-white backdrop-blur-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-secondary animate-pulse shrink-0" aria-hidden="true" />
              {c.tagline}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── multi-car road animation at the very bottom ── */}
      <div className="relative z-10 shrink-0">
        <AuthRoadStrip />
      </div>
    </aside>
  );
}
