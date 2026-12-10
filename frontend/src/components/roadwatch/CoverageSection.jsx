import { useEffect, useRef, useState } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import { History, MapPin, Route, ScanSearch, TrendingUp } from "lucide-react";
import { COVERAGE_ITEMS } from "@/content/roadwatch";

const ICONS = [ScanSearch, MapPin, History, TrendingUp];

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
          className="mt-14 overflow-hidden rounded-[24px] text-left lg:grid lg:min-h-[328px] lg:grid-cols-2"
        >
          <div className="relative z-10 bg-card p-8 sm:p-12">
            <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-accent text-primary">
              <Route className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-5 text-xl">Every report starts with one road.</p>
            <p className="mt-8 leading-relaxed text-muted-foreground">
              Damage, location, history and change are kept next to each other, so a damaged road is never just a
              single photo. It becomes a record you can return to, compare, and follow over time.
            </p>
          </div>
          <motion.div
            initial={{ x: isDesktop ? "-100%" : "0%" }}
            whileInView={{ x: "0%" }}
            viewport={{ once: false, amount: 0.25 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            style={{ y: isDesktop ? "0%" : reveal }}
            className="rounded-b-[24px] bg-accent p-8 sm:p-12 lg:rounded-b-none lg:rounded-r-[24px]"
          >
            <ul className="grid h-full grid-cols-1 content-center gap-x-4 gap-y-7 sm:grid-cols-2 lg:gap-x-8">
              {COVERAGE_ITEMS.map((item, index) => {
                const Icon = ICONS[index % ICONS.length];
                return (
                <li key={item.title} className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-primary text-primary-foreground shadow-[0_8px_18px_-10px_hsl(var(--primary)/0.6)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{item.title}</span>
                    <span className="mt-1 block text-sm leading-snug text-muted-foreground">{item.text}</span>
                  </span>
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