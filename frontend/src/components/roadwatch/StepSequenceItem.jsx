import { motion, useTransform } from "framer-motion";

export default function StepSequenceItem({ item, index, progress }) {
  const start = index * 0.18;
  const end = start + 0.22;
  const opacity = useTransform(progress, [start, end], [0, 1]);
  const x = useTransform(progress, [start, end], [-40, 0]);

  return (
    <motion.article style={{ opacity, x }}>
      <span className="mt-1 block text-4xl font-medium tracking-[-.04em]">{item.n}</span>
      <h3 className="mt-8 text-lg font-medium">{item.title}</h3>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{item.text}</p>
    </motion.article>
  );
}