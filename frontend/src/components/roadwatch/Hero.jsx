import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import RoadStrip from "@/components/roadwatch/RoadStrip";
import { HERO_BENEFITS, MEDIA } from "@/content/roadwatch";

export default function Hero() {
  const [activeBenefit, setActiveBenefit] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(
      () => setActiveBenefit((current) => (current + 1) % HERO_BENEFITS.length),
      2800
    );
    return () => window.clearInterval(timer);
  }, []);

  const { label, Icon } = HERO_BENEFITS[activeBenefit];

  return (
    <section id="top" className="relative min-h-[100svh] overflow-hidden bg-primary text-hero-foreground">
      <img
        src={MEDIA.hero}
        srcSet={`${MEDIA.heroSmall} 1280w, ${MEDIA.hero} 2560w`}
        sizes="100vw"
        alt=""
        aria-hidden="true"
        fetchpriority="high"
        className="absolute inset-0 h-full w-full object-cover object-[50%_60%]"
      />
      <div className="hero-readability-gradient absolute inset-0" aria-hidden="true" />

      <div className="relative mx-auto flex min-h-[100svh] w-full max-w-7xl flex-col px-5 pb-28 pt-28 sm:px-8 md:pb-36 md:pt-32 lg:max-w-none lg:px-[60px] lg:pb-[132px] lg:pt-[60px]">
        <div className="grid flex-1 items-start gap-6 md:gap-10 lg:grid-cols-[1fr_.9fr_.65fr]">
          <div className="lg:col-span-2 lg:self-center">
            <h1 className="max-w-3xl text-4xl font-medium leading-[1.03] tracking-[-.05em] sm:text-6xl lg:text-[clamp(3.25rem,5.4vw,5.25rem)]">
              <span className="block">Roads can be rough.</span>
              <span className="block font-semibold">Finding the problem shouldn't be.</span>
            </h1>

            <div aria-live="polite" className="mt-8 flex min-h-14 items-center justify-start">
              <AnimatePresence mode="wait">
                <motion.div
                  key={label}
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: [10, -4, 0], scale: [0.96, 1.03, 1] }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className="flex items-center gap-2 rounded-full bg-foreground/75 px-5 py-3 text-sm text-hero-foreground backdrop-blur-md"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hero-foreground/15">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  {label}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <div className="self-center rounded-[24px] bg-foreground/75 p-5 text-hero-foreground backdrop-blur-md md:absolute md:bottom-36 md:right-8 md:w-[300px] md:p-6 lg:bottom-[148px] lg:right-[60px]">
            <p className="!text-sm leading-relaxed sm:!text-lg">
              RoadWatch helps you find potholes, cracks, and other road damage from a simple image.
            </p>
            <Link
              to="/upload"
              className="mt-5 inline-flex items-center gap-3 rounded-full bg-hero-foreground px-6 py-3 text-sm font-semibold text-primary transition-transform hover:scale-[1.02] md:mt-7"
            >
              Analyze a Road
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to="/report-road-damage"
              className="mt-3 inline-flex items-center gap-3 rounded-full border border-hero-foreground/40 px-6 py-3 text-sm font-semibold text-hero-foreground transition-colors hover:bg-hero-foreground/10"
            >
              Report Road Damage
            </Link>
          </div>
        </div>
      </div>

      <RoadStrip className="absolute inset-x-0 bottom-0" />
    </section>
  );
}