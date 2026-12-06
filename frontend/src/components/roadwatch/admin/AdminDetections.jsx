import { RefreshCw } from "lucide-react";
import DamageBadge from "@/components/roadwatch/DamageBadge";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getDetections } from "@/services/api";
import { formatConfidence, formatDateTime } from "@/lib/roadwatch";

export default function AdminDetections() {
  const { status, data, error, reload } = useApi(() => getDetections({ limit: 50 }), []);
  const detections = data || [];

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
        {status === "success" && detections.length ? (
          <ul className="space-y-3">
            {detections.map((detection, index) => (
              <li
                key={detection.id || index}
                className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-border/60 bg-card px-5 py-4 text-card-foreground"
              >
                <DamageBadge value={detection.type} fallback={detection.label} />
                <span className="text-sm text-muted-foreground">
                  {detection.location?.name || detection.location?.address || "Location not returned"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatConfidence(detection.confidence)
                    ? `Confidence ${formatConfidence(detection.confidence)}`
                    : "Confidence not returned"}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatDateTime(detection.createdAt) || "Date not returned"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No detections have been recorded yet."
            emptyText="Individual detections returned by your analysis service appear here."
          />
        )}
      </div>
    </div>
  );
}