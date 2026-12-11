import { useState } from "react";
import { Check, Loader2, Lock, MapPin, Pencil, RefreshCw, Unlock, X } from "lucide-react";
import StatusBadge from "@/components/roadwatch/StatusBadge";
import StateBlock from "@/components/roadwatch/StateBlock";
import useApi from "@/hooks/useApi";
import { getAdminRoadAreas, rematchRoadArea, renameRoadArea, unlockRoadAreaName } from "@/services/api";
import { formatDate, formatNumber } from "@/lib/roadwatch";

/*
 * Admin -> Locations: one row per road patch (reports grouped by road and distance).
 * Shows where each road name came from and whether OpenStreetMap confirmed it. Renaming is checked
 * by the server (admins only); a renamed patch is locked so automatic matching never overwrites it.
 */

const SOURCE_LABELS = {
  osm: "OpenStreetMap road match",
  address_lookup: "Address lookup",
  photo_stamp: "Text printed on the photo",
  user_entered: "Entered by the reporter",
  place_text: "Place name sent with the report",
  admin: "Renamed by an admin",
  unknown: "No road name found",
};

const OSM_LABELS = {
  confirmed: { label: "Confirmed by OpenStreetMap", tone: "ok" },
  ambiguous: { label: "Several roads nearby (not confirmed)", tone: "warn" },
  unnamed_road: { label: "Road found, but it has no name in OpenStreetMap", tone: "warn" },
  no_road_nearby: { label: "No OpenStreetMap road close enough", tone: "warn" },
  unavailable: { label: "OpenStreetMap could not be reached", tone: "muted" },
  disabled: { label: "OpenStreetMap lookups are turned off", tone: "muted" },
};

const TONES = {
  ok: "bg-primary/10 text-primary",
  warn: "bg-secondary text-secondary-foreground",
  muted: "bg-muted text-muted-foreground",
};

const FILTERS = [
  { value: "all", label: "All" },
  { value: "review", label: "Needs review" },
  { value: "unknown", label: "Unknown road" },
  { value: "renamed", label: "Renamed" },
];

const isUnknown = (a) => !a.roadName || /^unknown road$/i.test(a.roadName);
const needsReview = (a) => !a.nameLocked && (isUnknown(a) || a.osmStatus !== "confirmed");

function Pill({ tone = "muted", children, title }) {
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${TONES[tone]}`}>
      {children}
    </span>
  );
}

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{children}</dd>
    </div>
  );
}

function LocationRow({ area, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(area.roadName);
  const [busy, setBusy] = useState(null); // rename | unlock | rematch
  const [error, setError] = useState(null);

  const run = async (kind, action) => {
    setBusy(kind);
    setError(null);
    try {
      onChanged(await action());
      setEditing(false);
    } catch (actionError) {
      setError(actionError?.message || "The change could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  const save = (event) => {
    event.preventDefault();
    const clean = name.trim().replace(/\s+/g, " ");
    if (clean.length < 2) {
      setError("Enter a road name (at least 2 characters).");
      return;
    }
    run("rename", () => renameRoadArea(area.id, clean));
  };

  const osm = OSM_LABELS[area.osmStatus];
  const place = [area.locality, area.city].filter(Boolean).join(", ");
  const regionLine = [area.district, area.state, area.postcode].filter(Boolean).join(", ");

  return (
    <li className="rounded-[24px] border border-border/60 bg-card px-5 py-4 text-card-foreground">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {editing ? (
            <form onSubmit={save} className="flex flex-wrap items-center gap-2">
              <label htmlFor={`rename-${area.id}`} className="sr-only">Road name</label>
              <input
                id={`rename-${area.id}`}
                value={name}
                maxLength={120}
                autoFocus
                onChange={(event) => setName(event.target.value)}
                className="min-w-56 rounded-full border border-border bg-background px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {busy === "rename" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
                Save name
              </button>
              <button
                type="button"
                onClick={() => { setEditing(false); setName(area.roadName); setError(null); }}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                Cancel
              </button>
            </form>
          ) : (
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className={isUnknown(area) ? "text-muted-foreground" : ""}>{area.roadName || "Unknown Road"}</span>
              {area.nameLocked ? (
                <Pill tone="ok" title="Renamed by an admin. Automatic matching will not change it.">
                  <Lock className="h-3 w-3" aria-hidden="true" /> Admin name, locked
                </Pill>
              ) : null}
            </p>
          )}
          <p className="mt-1 text-sm text-muted-foreground">{place || "Locality and city not recorded"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={area.condition} />
          {!editing ? (
            <button
              type="button"
              onClick={() => { setName(isUnknown(area) ? "" : area.roadName); setEditing(true); }}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Rename
            </button>
          ) : null}
          {area.nameLocked ? (
            <button
              type="button"
              onClick={() => run("unlock", () => unlockRoadAreaName(area.id))}
              disabled={busy !== null}
              title="Let automatic OpenStreetMap matching name this road again"
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              {busy === "unlock" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Unlock className="h-4 w-4" aria-hidden="true" />}
              Unlock
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => run("rematch", () => rematchRoadArea(area.id))}
            disabled={busy !== null}
            title="Run the OpenStreetMap road match again for this patch"
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            {busy === "rematch" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
            Re-check OSM
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Pill tone={area.nameSource === "osm" || area.nameSource === "admin" ? "ok" : "muted"} title={area.nameReason || undefined}>
          Source: {SOURCE_LABELS[area.nameSource] || "Not recorded"}
        </Pill>
        {osm ? (
          <Pill tone={osm.tone} title={area.osmReason || undefined}>{osm.label}</Pill>
        ) : (
          <Pill tone="muted">OSM check not run yet</Pill>
        )}
        {needsReview(area) ? <Pill tone="warn">Needs review</Pill> : null}
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Address">{area.fullAddress || regionLine || "Not recorded"}</Fact>
        <Fact label="Coordinates">
          {area.lat !== null && area.lng !== null ? `${area.lat.toFixed(5)}, ${area.lng.toFixed(5)}` : "Not recorded"}
        </Fact>
        <Fact label="Patch radius · reports">
          {area.radius !== null ? `${formatNumber(area.radius)} m` : "Not recorded"} · {formatNumber(area.reports)} {area.reports === 1 ? "report" : "reports"}
        </Fact>
        <Fact label="OpenStreetMap road">
          {area.osmWayId
            ? `Way ${area.osmWayId}${area.osmHighway ? ` (${area.osmHighway})` : ""}${area.osmDistance !== null ? `, ${area.osmDistance} m away` : ""}`
            : "No matched way"}
        </Fact>
      </dl>
      {area.nameReason ? <p className="mt-3 text-xs text-muted-foreground">{area.nameReason}</p> : null}
      <p className="mt-1 text-xs text-muted-foreground">
        {area.nameLocked && area.renamedAt ? `Renamed ${formatDate(area.renamedAt)} · ` : ""}
        {area.lastReportedAt ? `Last report ${formatDate(area.lastReportedAt)}` : ""}
      </p>
      {error ? (
        <p role="alert" className="mt-3 rounded-[16px] bg-destructive/10 px-4 py-2 text-sm text-destructive">{error}</p>
      ) : null}
    </li>
  );
}

export default function AdminLocations() {
  const { status, data, error, reload } = useApi(() => getAdminRoadAreas(), []);
  const [updated, setUpdated] = useState({}); // rows changed on this page since the last load
  const [filter, setFilter] = useState("all");

  const areas = (data || []).map((a) => updated[a.id] || a);
  const shown = areas.filter((a) =>
    filter === "review" ? needsReview(a) : filter === "unknown" ? isUnknown(a) : filter === "renamed" ? a.nameLocked : true
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter road patches">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                filter === f.value ? "bg-primary text-primary-foreground" : "border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
              {status === "success" && f.value !== "all"
                ? ` (${areas.filter((a) => (f.value === "review" ? needsReview(a) : f.value === "unknown" ? isUnknown(a) : a.nameLocked)).length})`
                : ""}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => { setUpdated({}); reload(); }}
          className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </button>
      </div>

      <div className="mt-6">
        {status === "success" && shown.length ? (
          <ul className="space-y-3">
            {shown.map((area) => (
              <LocationRow key={area.id} area={area} onChanged={(next) => setUpdated((u) => ({ ...u, [next.id]: next }))} />
            ))}
          </ul>
        ) : status === "success" && areas.length ? (
          <p className="rounded-[24px] border border-border/60 bg-card px-5 py-6 text-sm text-muted-foreground">
            No road patches match this filter.
          </p>
        ) : (
          <StateBlock
            status={status}
            error={error}
            onRetry={reload}
            emptyTitle="No locations are available yet."
            emptyText="Road patches appear here once reports with a location are saved."
          />
        )}
      </div>
    </div>
  );
}
