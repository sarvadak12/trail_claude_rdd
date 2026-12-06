import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * Steps a counter forward on a timer, for the small card animations.
 * Faster while the card is hovered (`active`). With reduced motion it never moves.
 */
export default function useLoop(interval, { active = false, speedUp = 0.6 } = {}) {
  const reduce = useReducedMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduce) return undefined;
    const id = window.setInterval(() => setTick((t) => t + 1), active ? interval * speedUp : interval);
    return () => window.clearInterval(id);
  }, [interval, active, speedUp, reduce]);
  return { tick, reduce };
}
