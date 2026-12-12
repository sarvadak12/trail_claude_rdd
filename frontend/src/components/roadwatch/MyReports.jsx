import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight, Globe, ImageOff, Lock, MapPin, Upload } from "lucide-react";
import StateBlock from "@/components/roadwatch/StateBlock";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import useApi from "@/hooks/useApi";
import { getRoadReports } from "@/services/api";
import { formatConfidence, formatDateTime } from "@/lib/roadwatch";

const PAGE_SIZE = 12;

function Thumb({ src }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
        <ImageOff className="h-5 w-5" aria-hidden="true" />
      </span>
    );
  }
  return (
    <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
  );
}

/**
 * The signed-in user's own saved reports, newest first. The list comes from the database through
 * GET /api/reports?mine=1, which the backend filters by the session's user id (never by anything the page sends).
 */
export default function MyReports() {
  const [page, setPage] = useState(1);
  const { status, data, error, reload } = useApi(
    () => getRoadReports({ mine: true, sort: "-created_at", page, limit: PAGE_SIZE }),
    [page]
  );
  const items = data?.items || [];
  const total = data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section aria-labelledby="my-reports-heading" className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="my-reports-heading" className="text-sm font-semibold">My reports</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {status === "success" ? `${total} saved report${total === 1 ? "" : "s"} — only you (and admins) can see the private ones.` : "Road photos you analysed and saved."}
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02]"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          Analyse a photo
        </Link>
      </div>

      <div className="mt-5">
        {status === "success" && items.length ? (
          <>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((r) => (
                <li key={r.id}>
                  <Link
                    to={`/reports/${encodeURIComponent(r.id)}`}
                    className="group flex h-full flex-col overflow-hidden rounded-[24px] border border-border/60 bg-card text-card-foreground transition-shadow hover:shadow-[0_18px_40px_-28px_hsl(var(--primary)/.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden">
                      <Thumb src={r.annotatedImageUrl || r.imageUrl} />
                      <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                        {r.isPublic ? <Globe className="h-3 w-3" aria-hidden="true" /> : <Lock className="h-3 w-3" aria-hidden="true" />}
                        {r.isPublic ? "Public" : "Private"}
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <DamageBadge value={r.damageType} fallback={r.rawDamageType} />
                        <StatusBadge value={r.status} />
                      </div>
                      <p className="flex items-start gap-2 text-sm font-semibold">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="line-clamp-2">{r.location?.name || r.address || "Location not recorded"}</span>
                      </p>
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatDateTime(r.createdAt) || "—"}
                        </span>
                        <span className="tabular-nums">
                          {typeof r.qualityScore === "number" ? `${r.qualityScore}/100` : ""}
                          {formatConfidence(r.confidence) ? ` · ${formatConfidence(r.confidence)}` : ""}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                        View report <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {pages > 1 ? (
              <nav className="mt-6 flex items-center justify-center gap-3 text-sm" aria-label="My reports pages">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-full border border-border px-4 py-2 font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="tabular-nums text-muted-foreground">Page {page} of {pages}</span>
                <button
                  type="button"
                  disabled={page >= pages}
                  onClick={() => setPage((p) => Math.min(pages, p + 1))}
                  className="rounded-full border border-border px-4 py-2 font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </nav>
            ) : null}
          </>
        ) : (
          <StateBlock
            status={status === "success" ? "empty" : status}
            error={error}
            onRetry={reload}
            rows={3}
            emptyTitle="You have not saved any reports yet."
            emptyText="Analyse a road photo and choose “Save report”: it will appear here every time you sign in."
          />
        )}
      </div>
    </section>
  );
}
