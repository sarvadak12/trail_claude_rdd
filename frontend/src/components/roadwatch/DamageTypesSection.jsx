import { motion } from "framer-motion";
import FeatureCard from "@/components/roadwatch/FeatureCard";
import RoadPulseLine from "@/components/roadwatch/RoadPulseLine";
import WindingRoadTrack from "@/components/roadwatch/WindingRoadTrack";
import { FEATURE_CARDS } from "@/content/roadwatch";

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

const gridVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.12 } },
};

export default function DamageTypesSection() {
  return (
    <section
      id="damage-types"
      className="bg-gradient-to-b from-service-top via-service-middle to-service-bottom px-8 py-24 text-foreground sm:px-12 lg:px-16 lg:py-32"
    >
      <motion.div
        initial="hidden"
        whileInView="visible"
        viewport={{ once: false, amount: 0.1 }}
        variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.1 } } }}
        className="mx-auto max-w-6xl"
      >
        <motion.div variants={fadeUp} className="mx-auto flex w-fit flex-col items-center gap-2 text-primary">
          <RoadPulseLine />
          <p className="text-center section-subtitle">The damage we look for</p>
        </motion.div>
        <motion.h2
          variants={fadeUp}
          className="mx-auto mt-8 max-w-5xl text-center text-5xl font-medium leading-[1.02] tracking-[-.04em] sm:text-7xl"
        >
          Because every road tells a different story.
        </motion.h2>

        <motion.div variants={gridVariants} className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURE_CARDS.map((card, index) => (
            <FeatureCard key={card.title} card={card} index={index} />
          ))}
        </motion.div>

        <motion.div variants={fadeUp} className="mt-10">
          <WindingRoadTrack className="mx-auto w-full" />
        </motion.div>
      </motion.div>
    </section>
  );
}