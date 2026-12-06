import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, CalendarDays, MapPin, ShieldCheck } from "lucide-react";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";
import { formatConfidence, formatDate } from "@/lib/roadwatch";

function readExtras(report) {
  const raw = report.raw || {};
  const severity = raw.severity ?? raw.severity_level ?? raw.severityLevel ?? null;
  const verification = raw.verified ?? raw.is_verified ?? raw.verification_status ?? raw.verificationStatus ?? null;

  return {
    severity: typeof severity === "string" || typeof severity === "number" ? String(severity) : null,
    verified: verification === true ? "Verified" : typeof verification === "string" ? verification : null,
    confidence: typeof report.confidence === "number" ? formatConfidence(report.confidence) : null,
  };
}

export default function CommunityReportPreview({ report, index = 0 }) {
  const [failed, setFailed] = useState(false);
  const { severity, verified, confidence } = readExtras(report);
  const media = report.annotatedImageUrl || report.imageUrl;
  const place = report.location?.name || report.location?.address || null;
  const date = formatDate(report.createdAt);
  const href = report.id ? `/reports/${report.id}` : null;
  const hasReveal = Boolean(confidence || report.reporterName || report.description);

  const content = (
    <>
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {media && !failed ? (
          <img
            src={media}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04] group-focus-within:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
            <EmptyRoad className="h-16 w-32" />
          </div>
        )}

        <div className="absolute inset-x-0 top-0 flex justify-end p-4">
          <span className="inline-flex translate-y-1 items-center gap-1.5 rounded-full bg-foreground/70 px-3 py-1.5 text-[11px] font-semibold text-primary-foreground opacity-0 backdrop-blur-md transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            View report
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </span>
        </div>

        {hasReveal ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-3 bg-gradient-to-t from-foreground/90 via-foreground/70 to-transparent px-5 pb-4 pt-14 opacity-0 transition-all duration-500 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100">
            <div className="space-y-1.5 text-xs leading-relaxed text-primary-foreground">
              {confidence ? (
                <p>
                  Detection confidence <span className="font-semibold">{confidence}</span>
                </p>
              ) : null}
              {report.reporterName ? (
                <p>
                  Reported by <span className="font-semibold">{report.reporterName}</span>
                </p>
              ) : null}
              {report.description ? <p className="line-clamp-2 text-primary-foreground/85">{report.description}</p> : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="p-5">
        <div className="flex flex-wrap items-center gap-2">
          <DamageBadge value={report.damageType} fallback={report.rawDamageType} />
          <StatusBadge value={report.status} />
          {severity ? (
            <span className="rounded-full border border-border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {severity}
            </span>
          ) : null}
          {verified ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 px-3 py-1 text-[11px] font-semibold text-primary">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {verified}
            </span>
          ) : null}
        </div>

        {place || date ? (
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {place ? (
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {place}
              </span>
            ) : null}
            {date ? (
              <span className="inline-flex items-center gap-2">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                {date}
              </span>
            ) : null}
          </p>
        ) : null}

        {href ? (
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
            Open report
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    </>
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: false, amount: 0.3 }}
      transition={{ duration: 0.5, delay: index * 0.12, ease: [0.22, 1, 0.36, 1] }}
    >
      <article className="group overflow-hidden rounded-[22px] border border-border/60 bg-background transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-[0_20px_45px_-28px_hsl(var(--primary)/0.55)] focus-within:-translate-y-1 focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-ring/40">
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