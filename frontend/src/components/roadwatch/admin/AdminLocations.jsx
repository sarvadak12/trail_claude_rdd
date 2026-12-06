import { RefreshCw } from "lucide-react";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getRoadLocations } from "@/services/api";
import { formatDate, formatNumber } from "@/lib/roadwatch";

export default function AdminLocations() {
  const { status, data, error, reload } = useApi(() => getRoadLocations(), []);
  const locations = data || [];

  return (
    <div>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="mt-6">
        {status === "success" && locations.length ? (
          <ul className="space-y-3">
            {locations.map((location, index) => (
              <li
                key={location.id || index}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-border/60 bg-card px-5 py-4 text-card-foreground"
              >
                <span className="font-semibold">{location.name || location.address || "Unnamed location"}</span>
                <span className="text-sm text-muted-foreground">
                  {typeof location.reports === "number" ? `${formatNumber(location.reports)} reports` : "Report count not returned"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {location.lat !== null && location.lng !== null
                    ? `${location.lat.toFixed(3)}, ${location.lng.toFixed(3)}`
                    : "Coordinates not returned"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatDate(location.lastReportedAt) || "Last report not returned"}
                </span>
                <StatusBadge value={location.latestStatus} />
              </li>
            ))}
          </ul>
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No locations are available yet."
            emptyText="Locations appear here once records include a road location."
          />
        )}
      </div>
    </div>
  );
}