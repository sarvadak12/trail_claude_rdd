import { useEffect, useRef, useState } from "react";
import { Check, Loader2, LocateFixed, MapPinOff, ShieldCheck, Tag, X } from "lucide-react";
import {
  LOCATION_SOURCES,
  formatCoords,
  readExifGps,
  requestCurrentPosition,
  suggestPlaceName,
  validateCoords,
} from "@/lib/geo";

/**
 * `loc` is owned by the Upload page:
 *   { state: "none" | "pending" | "confirmed" | "skipped", lat, lng, source, accuracy }
 * Only a "confirmed" location is ever attached to a saved report.
 */

const OPTION =
  "flex w-full items-center gap-3 rounded-[18px] border px-4 py-3 text-left text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50";
const FIELD =
  "w-full rounded-[14px] border border-border bg-background/70 px-4 py-2.5 text-sm outline-none transition-colors focus:border-primary";
const PRIMARY_BTN =
  "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-50";
const GHOST_BTN =
  "inline-flex items-center justify-center gap-2 rounded-full border border-primary/40 px-5 py-2.5 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50";

export default function LocationPanel({ loc, onChange, file, placeName, onPlaceNameChange, disabled = false }) {
  const [mode, setMode] = useState(null); // null | "current" | "geotag" | "skip"
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [manual, setManual] = useState({ lat: "", lng: "" });
  const [exif, setExif] = useState({ status: "idle", lat: null, lng: null });
  const [lookup, setLookup] = useState({ busy: false, error: null });
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Look for GPS metadata locally (the file never leaves the browser) whenever the geotag option is open.
  useEffect(() => {
    if (mode !== "geotag") return undefined;
    if (!file) {
      setExif({ status: "idle", lat: null, lng: null });
      return undefined;
    }
    let cancelled = false;
    setExif({ status: "checking", lat: null, lng: null });
    readExifGps(file).then((found) => {
      if (cancelled) return;
      setExif(found ? { status: "found", ...found } : { status: "none", lat: null, lng: null });
    });
    return () => {
      cancelled = true;
    };
  }, [mode, file]);

  const hasCoords = (loc.state === "pending" || loc.state === "confirmed") && typeof loc.lat === "number";

  const chooseCurrent = async () => {
    if (busy || disabled) return;
    setMode("current");
    setError(null);
    if (loc.state === "skipped") onChange({ state: "none" }); // picking another option un-selects Skip
    setBusy(true);
    try {
      const position = await requestCurrentPosition();
      if (!mounted.current) return;
      onChange({ state: "pending", lat: position.lat, lng: position.lng, source: "browser_gps", accuracy: position.accuracy });
    } catch (locationError) {
      if (mounted.current) setError(locationError.message || "Location could not be read.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const chooseGeotag = () => {
    if (disabled) return;
    setMode("geotag");
    setError(null);
    if (loc.state === "skipped") onChange({ state: "none" });
  };

  const chooseSkip = () => {
    if (disabled) return;
    setMode("skip");
    setError(null);
    onChange({ state: "skipped" });
  };

  const useExif = () => {
    onChange({ state: "pending", lat: exif.lat, lng: exif.lng, source: "exif_gps", accuracy: null });
  };

  const useManual = () => {
    const check = validateCoords(manual.lat, manual.lng);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    onChange({ state: "pending", lat: check.lat, lng: check.lng, source: "manual_location", accuracy: null });
  };

  const remove = () => {
    setMode(null);
    setError(null);
    setLookup({ busy: false, error: null });
    onChange({ state: "none" });
  };

  const confirm = () => onChange({ ...loc, state: "confirmed" });

  const lookupName = async () => {
    if (!hasCoords || lookup.busy) return;
    setLookup({ busy: true, error: null });
    try {
      const name = await suggestPlaceName(loc.lat, loc.lng);
      if (!mounted.current) return;
      if (name) onPlaceNameChange(name);
      setLookup({ busy: false, error: name ? null : "No place name was found for these coordinates." });
    } catch {
      if (mounted.current) setLookup({ busy: false, error: "The place-name lookup is unavailable right now." });
    }
  };

  const optionClass = (active) =>
    `${OPTION} ${active ? "border-primary bg-primary/10 text-primary" : "border-border/70 bg-card/60 text-card-foreground hover:border-primary/50"}`;

  return (
    <section
      aria-labelledby="location-heading"
      className="rounded-[24px] border border-white/60 bg-card/70 p-5 shadow-sm backdrop-blur-md sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="location-heading" className="text-base font-semibold">
            Location <span className="font-normal text-muted-foreground">(optional)</span>
          </h3>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            A location pins this report on the road map. RoadWatch only uses your position if you ask it to, and
            nothing is saved or shared until you confirm it and save the report. You can always skip this.
          </p>
        </div>
      </div>

      <div role="group" aria-label="Location options" className="mt-4 grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          aria-pressed={mode === "current"}
          disabled={disabled || busy}
          onClick={chooseCurrent}
          className={optionClass(mode === "current")}
        >
          {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" /> : <LocateFixed className="h-4 w-4 shrink-0" aria-hidden="true" />}
          Add Current Location
        </button>
        <button
          type="button"
          aria-pressed={mode === "geotag"}
          disabled={disabled || busy}
          onClick={chooseGeotag}
          className={optionClass(mode === "geotag")}
        >
          <Tag className="h-4 w-4 shrink-0" aria-hidden="true" />
          Add Geotag
        </button>
        <button
          type="button"
          aria-pressed={loc.state === "skipped"}
          disabled={disabled || busy}
          onClick={chooseSkip}
          className={optionClass(loc.state === "skipped")}
        >
          <MapPinOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          Skip Location
        </button>
      </div>

      <div aria-live="polite" className="mt-4 space-y-3">
        {busy ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Waiting for your browser. If it asks for permission, choose Allow to share your position with RoadWatch
            for this report.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-[14px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {/* Pending / confirmed coordinates */}
        {hasCoords ? (
          <div className="rounded-[18px] border border-primary/30 bg-primary/5 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {loc.state === "confirmed" ? "Location confirmed" : "Confirm this location"}
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatCoords(loc.lat, loc.lng)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Source: {LOCATION_SOURCES[loc.source]?.label || "Unknown"}
              {typeof loc.accuracy === "number" ? ` · accuracy about ${Math.round(loc.accuracy)} m` : ""}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {loc.state === "pending" ? (
                <button type="button" onClick={confirm} disabled={disabled} className={PRIMARY_BTN}>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Confirm location
                </button>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-primary">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Will be attached when you save
                </span>
              )}
              <button type="button" onClick={remove} disabled={disabled} className={GHOST_BTN}>
                <X className="h-4 w-4" aria-hidden="true" />
                Remove location
              </button>
            </div>
            {loc.state === "pending" ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Not confirmed yet — it will not be saved with the report unless you confirm it.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Skipped */}
        {loc.state === "skipped" ? (
          <p className="rounded-[14px] bg-muted px-4 py-3 text-sm text-muted-foreground">
            Skipping location. The report will be saved without coordinates and won't appear on the map.
          </p>
        ) : null}

        {/* Geotag panel */}
        {mode === "geotag" && !hasCoords ? (
          <div className="space-y-4 rounded-[18px] border border-border/70 bg-background/50 px-4 py-4">
            <div>
              <p className="text-sm font-semibold">From the image's metadata</p>
              {!file ? (
                <p className="mt-1 text-sm text-muted-foreground">Choose an image first to check it for GPS metadata.</p>
              ) : exif.status === "checking" ? (
                <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Checking this image on your device…
                </p>
              ) : exif.status === "found" ? (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <span className="text-sm">
                    GPS found in this image: <strong className="tabular-nums">{formatCoords(exif.lat, exif.lng)}</strong>
                  </span>
                  <button type="button" onClick={useExif} className={GHOST_BTN}>
                    Use these coordinates
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-sm text-muted-foreground">
                  No GPS metadata was found in this image. Many phones and apps remove it, and only JPEG photos are
                  read. You can enter coordinates below instead.
                </p>
              )}
            </div>

            <div>
              <p className="text-sm font-semibold">Enter coordinates manually</p>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="text-muted-foreground">Latitude</span>
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="e.g. 18.5204"
                    value={manual.lat}
                    onChange={(event) => setManual((current) => ({ ...current, lat: event.target.value }))}
                    className={`${FIELD} mt-1`}
                  />
                </label>
                <label className="block text-sm">
                  <span className="text-muted-foreground">Longitude</span>
                  <input
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="e.g. 73.8567"
                    value={manual.lng}
                    onChange={(event) => setManual((current) => ({ ...current, lng: event.target.value }))}
                    className={`${FIELD} mt-1`}
                  />
                </label>
              </div>
              <button type="button" onClick={useManual} className={`${GHOST_BTN} mt-3`}>
                Use these coordinates
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Place name — plain text, never auto-filled */}
      <div className="mt-5 border-t border-border/50 pt-4">
        <label className="block text-sm">
          <span className="font-semibold">Road or place name</span>{" "}
          <span className="text-muted-foreground">(optional)</span>
          <input
            value={placeName}
            disabled={disabled}
            onChange={(event) => onPlaceNameChange(event.target.value)}
            maxLength={200}
            placeholder="e.g. Old Mumbai–Pune Highway, near the bridge"
            className={`${FIELD} mt-2`}
          />
        </label>
        {hasCoords ? (
          <div className="mt-2 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={lookupName}
              disabled={lookup.busy || disabled}
              className="font-semibold text-primary underline disabled:opacity-50"
            >
              {lookup.busy ? "Looking up…" : "Suggest a name from these coordinates"}
            </button>{" "}
            — this sends the coordinates to OpenStreetMap's Nominatim service.
            {lookup.error ? <span className="ml-1 text-destructive">{lookup.error}</span> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
