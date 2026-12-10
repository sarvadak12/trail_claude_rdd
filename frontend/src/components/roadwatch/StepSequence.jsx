import { useRef } from "react";
import { motion, useScroll, useTransform } from "framer-motion";
import StepSequenceItem from "@/components/roadwatch/StepSequenceItem";

export default function StepSequence({ items }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.3"] });
  const fill = useTransform(scrollYProgress, [0.05, 0.85], [0, 1]);

  return (
    <motion.div ref={ref} className="relative mt-14">
      {/* line joining the steps (wide screens): grey track, filled in as the page scrolls */}
      <div className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[46px] hidden h-[2px] rounded-full bg-border lg:block" aria-hidden="true">
        <motion.div style={{ scaleX: fill }} className="h-full origin-left rounded-full bg-primary" />
      </div>
      <ol className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((item, index) => (
          <StepSequenceItem key={item.n} item={item} index={index} progress={scrollYProgress} />
        ))}
      </ol>
    </motion.div>
  );
}
