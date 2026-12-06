import { motion } from "framer-motion";
import ReportForm from "@/components/roadwatch/ReportForm";
import { MEDIA } from "@/content/roadwatch";

const panelVariants = {
  hidden: { opacity: 0, x: "var(--panel-x)", y: "var(--panel-y)" },
  visible: { opacity: 1, x: 0, y: 0, transition: { duration: 0.75, ease: [0.22, 1, 0.36, 1] } },
};

export default function ReportSection() {
  return (
    <section id="report" className="scroll-mt-6 bg-background px-5 py-24 sm:px-8 lg:px-[60px] lg:py-32">
      <div className="mx-auto max-w-7xl lg:max-w-none">
        <p className="text-sm font-semibold">Report road damage</p>
        <div className="mt-5 grid gap-6 md:grid-cols-3 md:items-start md:gap-4">
          <h2 className="max-w-4xl text-5xl font-medium tracking-[-.04em] sm:text-6xl md:col-span-2 lg:text-7xl">
            See a problem? Tell us about it.
          </h2>
          <p className="section-subtitle leading-snug text-muted-foreground md:pt-1">
            If you come across a damaged road, you can share an image and its location through RoadWatch.
          </p>
        </div>

        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: false, amount: 0.25 }}
          className="mt-16 grid overflow-hidden rounded-[28px] lg:grid-cols-2"
        >
          <div className="relative z-20 min-h-[420px] lg:min-h-[560px]">
            <img src={MEDIA.report} alt="" aria-hidden="true" className="h-full w-full object-cover" />
          </div>
          <motion.div
            variants={panelVariants}
            className="relative z-10 [--panel-x:0%] [--panel-y:-100%] [&>div]:h-full [&>div]:rounded-none lg:[--panel-x:-100%] lg:[--panel-y:0px]"
          >
            <ReportForm />
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}