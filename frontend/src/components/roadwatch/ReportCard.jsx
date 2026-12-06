import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { CalendarDays, MapPin, MapPinOff } from "lucide-react";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import { formatDateTime, normalizeDamageKey } from "@/lib/roadwatch";
import { reportModelFromSaved, shortReportId } from "@/lib/reportExport";

const CHIP = "inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground";

export default function ReportCard({ report, index = 0 }) {
  const [failed, setFailed] = useState(false);
  const href = report.id ? `/reports/${report.id}` : null;
  const media = report.annotatedImageUrl || report.imageUrl;
  const place = report.location?.name || report.location?.address || null;
  const date = formatDateTime(report.createdAt);
  const detections = report.detections || [];
  const hasCoords = typeof report.location?.lat === "number" && typeof report.location?.lng === "number";

  const types = [...new Map(detections.map((d) => [normalizeDamageKey(d.type) || String(d.type), d])).values()];
  const analysedClean = !detections.length && report.raw?.processing_status === "completed" && report.qualityScore !== null;

  const body = (
    <>
      {/* ── image — tighter 16/9 ratio ── */}
      <div className="relative aspect-video overflow-hidden bg-muted">
        {media && !failed ? (
          <img
            src={media}
            alt=""
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
            <EmptyRoad className="h-10 w-20" />
          </div>
        )}
      </div>

      {/* ── content ── */}
      <div className="flex flex-1 flex-col px-4 pb-3 pt-3">
        {report.id && (
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/60" title={report.id}>
            {shortReportId(report.id)}
          </p>
        )}

        {/* badges row */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {types.length ? (
            types.slice(0, 2).map((d, i) => <DamageBadge key={i} value={d.type} fallback={d.label} />)
          ) : analysedClean ? (
            <span className={CHIP}>No damage</span>
          ) : (
            <DamageBadge value={report.damageType} fallback={report.rawDamageType} />
          )}
          {types.length > 2 && <span className={CHIP}>+{types.length - 2}</span>}
          <StatusBadge value={report.status} />
        </div>

        {/* meta row 1 — date + detections */}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          {date && (
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-3 w-3" aria-hidden="true" />
              {date}
            </span>
          )}
          {detections.length > 0 && (
            <span>{detections.length} {detections.length === 1 ? "detection" : "detections"}</span>
          )}
        </p>

        {/* meta row 2 — location */}
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
          {place && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              <span className="truncate max-w-[140px]">{place}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            {hasCoords ? (
              <><MapPin className="h-3 w-3" aria-hidden="true" />Geotagged</>
            ) : (
              <><MapPinOff className="h-3 w-3" aria-hidden="true" />No location</>
            )}
          </span>
        </p>

        {report.description && (
          <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
            {report.description}
          </p>
        )}
      </div>
    </>
  );

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.04, 0.25), ease: [0.22, 1, 0.36, 1] }}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border/60 bg-card text-card-foreground transition-colors hover:border-primary/40"
    >
      {href ? (
        <Link to={href} className="flex flex-1 flex-col">{body}</Link>
      ) : (
        <div className="flex flex-1 flex-col">{body}</div>
      )}
      {href && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5">
          <Link to={href} className="text-[11px] font-semibold text-primary hover:underline">
            View Report →
          </Link>
          <DownloadReportButton
            compact
            label="Download"
            getModel={() => reportModelFromSaved(report)}
            getImage={() => report.imageUrl || null}
          />
        </div>
      )}
    </motion.article>
  );
}
