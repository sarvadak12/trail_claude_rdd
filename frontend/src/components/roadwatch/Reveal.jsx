import { motion } from "framer-motion";

/**
 * Fades a block in once, the first time it scrolls into view.
 * Use it for whole sections below the fold, not for every card.
 * Respects "reduce motion" through <MotionConfig reducedMotion="user"> in App.jsx.
 */
export default function Reveal({ children, className = "", delay = 0, as = "div" }) {
  const Tag = motion[as] || motion.div;
  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Tag>
  );
}
