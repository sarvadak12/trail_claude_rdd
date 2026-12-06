import { useEffect, useRef, useState } from "react";
import { animate, useInView } from "framer-motion";

export default function StatTile({ label, value, icon: Icon, hint, className = "" }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const target = typeof value === "number" && Number.isFinite(value) ? value : null;
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (target === null || !inView) return undefined;
    const controls = animate(0, target, {
      duration: 0.9,
      ease: "easeOut",
      onUpdate: (current) => setDisplay(current),
    });
    return () => controls.stop();
  }, [inView, target]);

  return (
    <article ref={ref} className={`rounded-[24px] bg-primary-foreground p-6 text-primary ${className}`}>
      <div className="flex items-start justify-between gap-4">
        {Icon ? (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        ) : null}
        <span className="text-4xl font-medium tracking-[-.04em] sm:text-5xl">
          {target === null ? "—" : Math.round(display).toLocaleString()}
        </span>
      </div>
      <p className="mt-6 text-sm font-semibold">{label}</p>
      {hint ? <p className="mt-1 text-sm opacity-70">{hint}</p> : null}
    </article>
  );
}