import { Link } from "react-router-dom";
import { CircleDot, ClipboardList, History, MapPin } from "lucide-react";
import StatTile from "@/components/roadwatch/StatTile";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getRoadAnalytics } from "@/services/api";

const TILES = [
  { key: "totalReports", label: "Reports recorded", Icon: ClipboardList },
  { key: "potholes", label: "Potholes found", Icon: CircleDot },
  { key: "cracks", label: "Crack reports", Icon: History },
  { key: "locations", label: "Locations covered", Icon: MapPin },
];

export default function SnapshotSection() {
  const { status, data, error, reload } = useApi(() => getRoadAnalytics(), []);
  const tiles = TILES.map((tile) => ({ ...tile, value: data ? data[tile.key] : null }));
  const hasValues = tiles.some((tile) => typeof tile.value === "number");

  return (
    <section className="bg-primary px-5 py-24 text-primary-foreground sm:px-8 lg:py-32">
      <div className="mx-auto max-w-7xl">
        <p className="text-center text-secondary">Road condition at a glance</p>
        <h2 className="mx-auto mt-6 max-w-4xl text-center text-5xl font-medium tracking-[-.04em] sm:text-7xl">
          The numbers behind the roads you travel.
        </h2>

        <div className="mt-14">
          {status === "success" && hasValues ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {tiles.map(({ key, label, value, Icon }) => (
                <StatTile key={key} label={label} value={value} icon={Icon} />
              ))}
            </div>
          ) : (
            <StateBlock
              status={status}
              error={error}
              onRetry={reload}
              tone="onDark"
              rows={4}
              emptyTitle="No road data has been recorded yet."
              emptyText="Analytics appear here as soon as your RoadWatch data source returns records."
              emptyAction={
                <Link
                  to="/report-road-damage"
                  className="inline-flex items-center gap-2 rounded-full bg-hero-foreground px-6 py-3 text-sm font-semibold text-primary transition-transform hover:scale-[1.02]"
                >
                  Report road damage
                </Link>
              }
            />
          )}
        </div>
      </div>
    </section>
  );
}