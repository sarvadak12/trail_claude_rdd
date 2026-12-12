import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Globe, Loader2, Lock, RefreshCw, Save } from "lucide-react";

/**
 * Presentational only. The Upload page owns the save state:
 *   save = { status: "idle" | "saving" | "saved" | "failed", error, report }
 * "saved" is only ever set after the database write has been read back.
 */
export default function SaveReportPanel({
  isAuthenticated,
  authLoading = false,
  save,
  onSave,
  isPublic,
  onPublicChange,
  locationPending = false,
  hasConfirmedLocation = false,
  displayId,
  reportId,
}) {
  const shell = "rounded-[24px] border border-white/60 bg-card/70 p-5 shadow-sm backdrop-blur-md sm:p-6";

  if (save.status === "saved") {
    return (
      <section role="status" aria-live="polite" className={`${shell} border-primary/40`}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold">Saved to Road History</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Report {displayId} is stored with your account
              {hasConfirmedLocation ? " and will appear on the road map" : ""}.{" "}
              {save.report?.isPublic ? (
                <span className="inline-flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  Shared publicly.
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Visible only to you.
                </span>
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link
                to={`/reports/${reportId}`}
                className="inline-flex items-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02]"
              >
                View saved report
              </Link>
              <Link
                to="/public/road-history"
                className="inline-flex items-center rounded-full border border-primary/40 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
              >
                Open Road History
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!isAuthenticated && !authLoading) {
    return (
      <section className={shell}>
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <h3 className="text-base font-semibold">Sign in to save this report</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Saved reports are tied to your account so they stay in Road History after you close the page. You can
              still download this report without signing in.
            </p>
            <Link
              to="/login"
              className="mt-4 inline-flex items-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02]"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const saving = save.status === "saving";
  const failed = save.status === "failed";

  return (
    <section aria-labelledby="save-heading" className={shell}>
      <h3 id="save-heading" className="text-base font-semibold">
        Save to Road History
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Keeps this analysis, its detections and any confirmed location so you can open it again later.
      </p>

      <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={isPublic}
          disabled={saving}
          onChange={(event) => onPublicChange(event.target.checked)}
          className="mt-1 h-4 w-4 accent-[hsl(var(--primary))]"
        />
        <span>
          <span className="font-semibold">Share publicly</span>
          <span className="block text-muted-foreground">
            Off by default. When on, anyone can see this report in public history
            {hasConfirmedLocation ? ", including the exact coordinates you confirmed" : ""}.
          </span>
        </span>
      </label>

      {failed ? (
        <p role="alert" className="mt-4 flex items-start gap-2 rounded-[14px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Save failed.</strong> {save.error || "The report could not be saved."}{" "}
            {save.existingReportId ? (
              <Link to={`/reports/${encodeURIComponent(save.existingReportId)}`} className="font-semibold underline">
                Open the saved report
              </Link>
            ) : (
              <>Nothing was added to Road History — you can retry safely.</>
            )}
          </span>
        </p>
      ) : null}

      {locationPending ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Confirm or remove the location above before saving.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onSave}
          disabled={saving || locationPending || authLoading}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Saving report…
            </>
          ) : failed ? (
            <>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry saving
            </>
          ) : (
            <>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save report
            </>
          )}
        </button>
      </div>
    </section>
  );
}
