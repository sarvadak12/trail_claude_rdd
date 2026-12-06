import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { ANALYSIS_FEATURES, MEDIA } from "@/content/roadwatch";

const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: (index) => ({ opacity: 1, y: 0, transition: { delay: 0.65 + index * 0.14, duration: 0.45 } }),
};

export default function AnalysisSection() {
  const [isDesktop, setIsDesktop] = useState(() => window.matchMedia("(min-width: 1024px)").matches);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return (
    <section id="analysis" className="bg-accent px-5 py-24 sm:px-8 lg:py-32">
      <div className="mx-auto max-w-7xl">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: false, amount: 0.25 }}
          className="grid overflow-hidden rounded-[28px] lg:grid-cols-2"
        >
          <div className="relative z-20 min-h-[420px]">
            <img src={MEDIA.analysis} alt="" aria-hidden="true" className="h-full w-full object-cover" />
          </div>
          <motion.div
            initial={isDesktop ? { x: "-100%", opacity: 1 } : { y: "-100%", opacity: 1 }}
            whileInView={{ x: "0%", y: "0%", opacity: 1 }}
            viewport={{ once: false, amount: 0.15 }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 rounded-b-[28px] bg-card p-8 sm:p-14 lg:rounded-b-none lg:rounded-r-[28px]"
          >
            <p className="text-sm font-semibold">Road condition analysis</p>
            <h2 className="mt-6 text-5xl font-medium tracking-[-.04em] sm:text-6xl">
              Inspect every road, defect by defect.
            </h2>
            <p className="mt-6 max-w-lg section-subtitle leading-relaxed text-muted-foreground">
              Upload a single photograph and RoadWatch pinpoints potholes and cracks, grades their severity and scores the condition of the road.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
              {ANALYSIS_FEATURES.map(({ title, text, Icon }, index) => (
                <motion.div
                  custom={index}
                  variants={itemVariants}
                  key={title}
                  className="flex items-start gap-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[50%] bg-primary text-primary-foreground">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold">{title}</span>
                    <span className="mt-1 block text-sm leading-snug text-muted-foreground">{text}</span>
                  </span>
                </motion.div>
              ))}
            </div>

            <Link
              to="/upload"
              className="mt-10 inline-flex items-center gap-3 rounded-full bg-primary px-7 py-4 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
            >
              Analyze a Road
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}