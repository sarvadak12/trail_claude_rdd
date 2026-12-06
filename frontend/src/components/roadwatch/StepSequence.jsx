import { useRef } from "react";
import { motion, useScroll } from "framer-motion";
import StepSequenceItem from "@/components/roadwatch/StepSequenceItem";

export default function StepSequence({ items }) {
  const ref = useRef(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.3"] });

  return (
    <motion.div ref={ref} className="mt-12 grid min-h-[220px] gap-x-4 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item, index) => (
        <StepSequenceItem key={item.n} item={item} index={index} progress={scrollYProgress} />
      ))}
    </motion.div>
  );
}