import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";

const cardVariants = {
  hidden: { opacity: 0, y: 26 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.22, 1, 0.36, 1] } },
};

export default function FeatureCard({ card, index }) {
  const { title, text, Icon, to, cta, Animation } = card;
  const [active, setActive] = useState(false);

  return (
    <motion.article variants={cardVariants} className="group h-full">
      <Link
        to={to}
        onMouseEnter={() => setActive(true)}
        onMouseLeave={() => setActive(false)}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        className="flex h-full flex-col rounded-[24px] bg-hero-foreground p-6 text-primary outline-none transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_26px_55px_-34px_hsl(var(--primary)/0.5)] focus-visible:-translate-y-1.5 focus-visible:ring-2 focus-visible:ring-primary/40 sm:p-7"
      >
        <div className="relative h-[140px] overflow-hidden rounded-[18px] bg-accent">
          <Animation active={active} />
        </div>

        <div className="mt-6 flex items-start justify-between">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 transition-transform duration-300 group-hover:scale-110">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-xs text-primary/70">{String(index + 1).padStart(2, "0")}</span>
        </div>

        <h3 className="mt-6 text-xl font-medium tracking-[-.03em]">{title}</h3>
        <p className="mt-3 text-sm leading-relaxed text-primary/80">{text}</p>

        <div className="mt-auto pt-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 px-5 py-2.5 text-xs font-semibold text-primary transition-all duration-300 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground group-focus-within:border-primary group-focus-within:bg-primary group-focus-within:text-primary-foreground">
            {cta}
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1"
              aria-hidden="true"
            />
          </span>
        </div>
      </Link>
    </motion.article>
  );
}