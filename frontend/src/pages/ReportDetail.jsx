import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Activity, ArrowLeft, CalendarDays, Globe, Hash, Lock, Mail, MapPin, User } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import DetectionImage from "@/components/roadwatch/DetectionImage";
import DetectionList from "@/components/roadwatch/DetectionList";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import StateBlock from "@/components/roadwatch/StateBlock";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import useApi from "@/hooks/useApi";
import { getRoadReport } from "@/services/api";
import { formatConfidence, formatDateTime } from "@/lib/roadwatch";
import { LOCATION_SOURCES } from "@/lib/geo";
import { reportModelFromSaved, shortReportId } from "@/lib/reportExport";

function MetaRow({ icon: Icon, children }) {
  if (!children) return null;
  return (
    <div className="flex items-start gap-3 rounded-[16px] bg-muted px-4 py-3 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export default function ReportDetail() {
  const [activeIndex, setActiveIndex] = useState(null);
  const { id } = useParams();
  const { status, data, error, reload } = useApi(() => getRoadReport(id), [id]);

  const report = status === "success" ? data : null;
  const hasContent = Boolean(
    report && (report.id || report.imageUrl || report.annotatedImageUrl || report.damageType || report.location)
  );
  const place = report?.location?.name || report?.location?.address || null;

  return (
    <PageShell>
      <Link
        to="/reports"
        className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All reports
      </Link>

      {hasContent ? (
        <>
          <header className="mt-8">
            <div className="flex flex-wrap items-center gap-3">
              <DamageBadge value={report.damageType} fallback={report.rawDamageType} />
              <StatusBadge value={report.status} />
            </div>
            <h1 className="mt-6 max-w-3xl text-4xl font-medium tracking-[-.04em] sm:text-5xl">
              {place || "Road report"}
            </h1>
            {report.description ? (
              <p className="section-subtitle mt-5 max-w-2xl leading-relaxed text-muted-foreground">
                {report.description}
              </p>
            ) : null}
            <DownloadReportButton
              showJson
              className="mt-6"
              getModel={() => reportModelFromSaved(report)}
              getImage={() => report.imageUrl || null}
            />
          </header>

          <div className="mt-10 grid gap-6 lg:grid-cols-[1.1fr_.9fr]">
            <DetectionImage
              imageUrl={report.annotatedImageUrl || report.imageUrl}
              detections={report.detections}
              showBoxes={!report.annotatedImageUrl}
              alt="Reported road damage"
              className="max-h-[560px]"
              activeIndex={activeIndex}
              onActiveChange={setActiveIndex}
            />

            <div className="space-y-4">
              <div className="grid gap-3">
                <MetaRow icon={Hash}>
                  <span className="block font-semibold">{shortReportId(report.id)}</span>
                  <span className="block break-all text-xs text-muted-foreground">{report.id}</span>
                </MetaRow>
                <MetaRow icon={CalendarDays}>{formatDateTime(report.createdAt)}</MetaRow>
                <MetaRow icon={MapPin}>
                  {report.location?.address || report.location?.name}
                  {typeof report.location?.lat === "number" && typeof report.location?.lng === "number"
                    ? ` · ${report.location.lat.toFixed(4)}, ${report.location.lng.toFixed(4)}`
                    : ""}
                  {LOCATION_SOURCES[report.locationSource] && typeof report.location?.lat === "number"
                    ? ` · ${LOCATION_SOURCES[report.locationSource].short}`
                    : ""}
                </MetaRow>
                {typeof report.qualityScore === "number" ? (
                  <MetaRow icon={Activity}>
                    Road quality {report.qualityScore}/100{report.qualityCategory ? ` · ${report.qualityCategory}` : ""}
                  </MetaRow>
                ) : null}
                {report.isPublic === false ? <MetaRow icon={Lock}>Private — visible only to you</MetaRow> : null}
                {report.isPublic === true ? <MetaRow icon={Globe}>Shared publicly</MetaRow> : null}
                <MetaRow icon={User}>{report.reporterName}</MetaRow>
                <MetaRow icon={Mail}>{report.reporterEmail}</MetaRow>
                {formatConfidence(report.confidence) ? (
                  <MetaRow icon={Hash}>Confidence {formatConfidence(report.confidence)}</MetaRow>
                ) : null}
              </div>

              <DetectionList
                detections={report.detections}
                heading="Detections in this record"
                activeIndex={activeIndex}
                onActiveChange={setActiveIndex}
                emptyText="No detections were returned with this report."
              />
            </div>
          </div>
        </>
      ) : (
        <div className="mt-10">
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="This report could not be found."
            emptyText="It may have been removed, or the link is no longer valid."
          />
        </div>
      )}
    </PageShell>
  );
}