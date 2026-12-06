import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";
import { formatDate } from "@/lib/roadwatch";

export default function CommunityReportRow({ report, index = 0 }) {
  const [failed, setFailed] = useState(false);
  const media = report.annotatedImageUrl || report.imageUrl;
  const place = report.location?.name || report.location?.address || null;
  const date = formatDate(report.createdAt);
  const href = report.id ? `/reports/${report.id}` : null;

  const content = (
    <div className="flex items-center gap-4 p-3">
      <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-[14px] bg-muted">
        {media && !failed ? (
          <img
            src={media}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
            <EmptyRoad className="h-8 w-14" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <DamageBadge value={report.damageType} fallback={report.rawDamageType} />
          <StatusBadge value={report.status} />
        </div>
        {place || date ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {place ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {place}
              </span>
            ) : null}
            {date ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3 w-3" aria-hidden="true" />
                {date}
              </span>
            ) : null}
          </p>
        ) : null}
      </div>

      {href ? (
        <ArrowRight
          className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300 group-hover:translate-x-1 group-hover:text-primary"
          aria-hidden="true"
        />
      ) : null}
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: false, amount: 0.4 }}
      transition={{ duration: 0.45, delay: index * 0.12, ease: [0.22, 1, 0.36, 1] }}
    >
      <article className="group rounded-[18px] border border-border/60 bg-background transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_16px_35px_-26px_hsl(var(--primary)/0.55)] focus-within:-translate-y-1 focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-ring/40">
        {href ? (
          <Link to={href} className="block focus-visible:outline-none">
            {content}
          </Link>
        ) : (
          <div className="block">{content}</div>
        )}
      </article>
    </motion.div>
  );
}