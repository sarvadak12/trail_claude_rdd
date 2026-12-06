import { CircleDot, ClipboardList, History, MapPin, RefreshCw } from "lucide-react";
import StatTile from "@/components/roadwatch/StatTile";
import TrendChart from "@/components/roadwatch/TrendChart";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getRoadAnalytics } from "@/services/api";

export default function AdminAnalytics() {
  const { status, data, error, reload } = useApi(() => getRoadAnalytics(), []);

  const tiles = [
    { key: "totalReports", label: "Reports recorded", Icon: ClipboardList },
    { key: "potholes", label: "Potholes found", Icon: CircleDot },
    { key: "cracks", label: "Crack reports", Icon: History },
    { key: "locations", label: "Locations covered", Icon: MapPin },
  ].map((tile) => ({ ...tile, value: data ? data[tile.key] : null }));

  const hasTiles = tiles.some((tile) => typeof tile.value === "number");
  const series = data?.series || [];
  const breakdown = data?.byDamageType || [];
  const hasContent = status === "success" && (hasTiles || series.length || breakdown.length);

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

      <div className="mt-6 space-y-6">
        {hasContent ? (
          <>
            {hasTiles ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {tiles.map(({ key, label, value, Icon }) => (
                  <StatTile key={key} label={label} value={value} icon={Icon} />
                ))}
              </div>
            ) : null}

            {series.length ? (
              <div className="rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground">
                <p className="text-sm font-semibold">Reports over time</p>
                <div className="mt-5">
                  <TrendChart data={series} />
                </div>
              </div>
            ) : null}

            {breakdown.length ? (
              <div className="rounded-[28px] border border-border/60 bg-card p-6 text-card-foreground">
                <p className="text-sm font-semibold">Reports by damage type</p>
                <div className="mt-5">
                  <TrendChart
                    data={breakdown.map((entry) => ({ label: entry.label, value: entry.count }))}
                    kind="bar"
                  />
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No analytics have been returned yet."
            emptyText="Totals, trends and breakdowns come straight from your RoadWatch analytics endpoint."
          />
        )}
      </div>
    </div>
  );
}