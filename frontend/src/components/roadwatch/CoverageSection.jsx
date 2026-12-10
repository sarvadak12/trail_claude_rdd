import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { History, MapPin, ScanSearch, TrendingUp } from "lucide-react";
import { COVERAGE_ITEMS } from "@/content/roadwatch";
import { DamageArt, MapArt, ReportsArt, RoadScene, TrendArt } from "./CoverageArt";

const ICONS = [ScanSearch, MapPin, History, TrendingUp];
const ART = [DamageArt, MapArt, ReportsArt, TrendArt];

// An example of one road's record over time (illustration only, not live data).
const EXAMPLE_RECORD = {
  place: "Sinhgad Rd, Shivane",
  city: "Pune",
  events: [
    { date: "12 Aug", label: "Pothole reported", score: 52, band: "Poor" },
    { date: "03 Sep", label: "Re-checked, still open", score: 47, band: "Poor" },
    { date: "09 Oct", label: "Repaired and verified", score: 86, band: "Good" },
  ],
};

function bandClass(band) {
  return band === "Good"
    ? "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
    : "bg-amber-500/15 text-amber-800 dark:text-amber-300";
}

export default function CoverageSection() {
  const cardRef = useRef(null);
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia("(min-width: 1024px)").matches);
  const { scrollYProgress } = useScroll({ target: cardRef, offset: ["start end", "center center"] });
  const reveal = useTransform(scrollYProgress, [0, 1], ["-100%", "0%"]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return (
    <section id="coverage" className="bg-background px-5 py-24 sm:px-8 lg:py-32">
      <div className="mx-auto max-w-6xl text-center">
        <h2 className="text-4xl font-medium tracking-[-.04em] sm:text-6xl">
          A clearer view of the roads around us.
        </h2>
        <p className="about-subtitle mx-auto mt-5 max-w-2xl leading-relaxed text-muted-foreground">
          From a single damaged road to a wider picture of road conditions, RoadWatch keeps the information
          together.
        </p>

        <div
          ref={cardRef}
          className="mt-14 overflow-hidden rounded-[28px] border border-border/60 text-left shadow-[0_30px_60px_-40px_hsl(var(--primary)/0.45)] lg:grid lg:grid-cols-[1.05fr_1fr]"
        >
          {/* Left: the idea, shown with one road's record */}
          <div className="relative z-10 flex flex-col bg-card p-8 sm:p-12">
            <h3 className="text-2xl font-medium tracking-[-.02em] sm:text-[28px]">Every report starts with one road.</h3>
            <p className="mt-4 max-w-md leading-relaxed text-muted-foreground">
              Damage, location, history and change are kept together, so a damaged road is never just a single
              photo. It becomes a record you can return to, compare, and follow over time.
            </p>

            <figure className="mt-8 overflow-hidden rounded-[18px] border border-border/70 bg-background/60">
              <RoadScene className="block h-auto w-full" />
              <div className="p-5">
              <figcaption className="flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                  {EXAMPLE_RECORD.place}
                  <span className="font-normal text-muted-foreground">· {EXAMPLE_RECORD.city}</span>
                </span>
                <span className="text-xs text-muted-foreground">Example record</span>
              </figcaption>
              <ol className="relative mt-4 space-y-3 before:absolute before:bottom-3 before:left-[5px] before:top-3 before:w-px before:bg-border">
                {EXAMPLE_RECORD.events.map((e, i) => (
                  <li key={e.date} className="relative flex items-center gap-3 pl-6">
                    <span
                      className={`absolute left-0 h-[11px] w-[11px] rounded-full border-2 border-card ${
                        i === EXAMPLE_RECORD.events.length - 1 ? "bg-emerald-600" : "bg-primary"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="w-14 shrink-0 text-xs tabular-nums text-muted-foreground">{e.date}</span>
                    <span className="flex-1 text-sm">{e.label}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${bandClass(e.band)}`}>
                      {e.score} · {e.band}
                    </span>
                  </li>
                ))}
              </ol>
              </div>
            </figure>
          </div>

          {/* Right: what RoadWatch keeps for every road */}
          <motion.div
            initial={{ x: isDesktop ? "-100%" : "0%" }}
            whileInView={{ x: "0%" }}
            viewport={{ once: false, amount: 0.25 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            style={{ y: isDesktop ? "0%" : reveal }}
            className="bg-accent p-6 sm:p-10"
          >
            <ul className="grid h-full grid-cols-1 content-center gap-4 sm:grid-cols-2">
              {COVERAGE_ITEMS.map((item, index) => {
                const Icon = ICONS[index % ICONS.length];
                const Art = ART[index % ART.length];
                return (
                  <li
                    key={item.title}
                    className="rounded-[18px] bg-card/70 p-4 ring-1 ring-border/50 transition-colors hover:bg-card"
                  >
                    <Art className="block h-auto w-full" />
                    <span className="mt-4 flex items-center gap-2.5 font-semibold">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      {item.title}
                    </span>
                    <span className="mt-1 block text-sm leading-snug text-muted-foreground">{item.text}</span>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
