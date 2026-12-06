import { RefreshCw, ServerCrash, WifiOff } from "lucide-react";
import EmptyRoad from "@/components/roadwatch/EmptyRoad";

const ERROR_TITLES = {
  unconfigured: "RoadWatch API not connected yet",
  network: "Cannot reach the RoadWatch API",
  http: "The RoadWatch API returned an error",
};

const SKELETON_ROWS = {
  1: "grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
};

function Skeleton({ rows, tone }) {
  const columns = SKELETON_ROWS[rows] || "sm:grid-cols-2 lg:grid-cols-3";
  const block = tone === "onDark" ? "bg-hero-foreground/10" : "bg-muted";
  return (
    <div className={`grid gap-4 ${columns}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className={`h-40 animate-pulse rounded-[24px] ${block}`} />
      ))}
    </div>
  );
}

function Panel({ children, tone }) {
  const surface = tone === "onDark" ? "bg-hero-foreground/10 text-hero-foreground" : "bg-card text-card-foreground";
  return (
    <div className={`rounded-[24px] border border-border/60 px-6 py-10 text-center sm:px-10 ${surface}`}>
      {children}
    </div>
  );
}

export default function StateBlock({
  status,
  error,
  onRetry,
  emptyTitle = "No data available yet.",
  emptyText,
  emptyAction = null,
  errorTitle,
  rows = 3,
  tone = "light",
  className = "",
}) {
  const muted = tone === "onDark" ? "text-hero-foreground/70" : "text-muted-foreground";

  if (status === "loading") {
    return (
      <div className={className}>
        <Skeleton rows={rows} tone={tone} />
      </div>
    );
  }

  if (status === "error") {
    const kind = error?.kind || "http";
    const Icon = kind === "network" ? WifiOff : ServerCrash;
    return (
      <div className={className}>
        <Panel tone={tone}>
          <span
            className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${
              tone === "onDark" ? "bg-hero-foreground/15" : "bg-primary/10"
            }`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <h3 className="mt-5 text-xl font-medium">{errorTitle || ERROR_TITLES[kind] || ERROR_TITLES.http}</h3>
          <p className={`mx-auto mt-3 max-w-md leading-relaxed ${muted}`}>
            {error?.message || "The request could not be completed."}
          </p>
          {kind === "unconfigured" ? (
            <p className={`mx-auto mt-2 max-w-md text-sm ${muted}`}>
              Add your RoadWatch backend URL (VITE_API_BASE_URL) and this screen will fill with live records.
            </p>
          ) : null}
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className={`mt-7 inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition-transform hover:scale-[1.02] ${
                tone === "onDark" ? "bg-hero-foreground text-primary" : "bg-primary text-primary-foreground"
              }`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          ) : null}
        </Panel>
      </div>
    );
  }

  return (
    <div className={className}>
      <Panel tone={tone}>
        <EmptyRoad className={`mx-auto h-16 w-32 ${tone === "onDark" ? "text-hero-foreground/60" : "text-muted-foreground/60"}`} />
        <h3 className="mt-5 text-xl font-medium">{emptyTitle}</h3>
        {emptyText ? <p className={`mx-auto mt-3 max-w-md leading-relaxed ${muted}`}>{emptyText}</p> : null}
        {emptyAction ? <div className="mt-7 flex justify-center">{emptyAction}</div> : null}
      </Panel>
    </div>
  );
}