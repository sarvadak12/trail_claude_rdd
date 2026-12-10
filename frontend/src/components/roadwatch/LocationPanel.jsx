import { Loader2, LocateFixed, Lock, Search } from "lucide-react";

/**
 * Location card on the upload page: Latitude, Longitude, Area, City.
 * Filled automatically from the photo's GPS data, or from the coordinates printed on the photo (OCR).
 * When the photo carries no location, an address box appears; "Find coordinates" fills the cells from it.
 */

const SOURCE_TEXT = {
  idle: { text: "Fills in automatically when you add a photo", dot: "hsl(var(--muted-foreground))" },
  reading: { text: "Checking the photo for GPS data…", busy: true },
  "ocr-reading": { text: "Not geotagged. Reading the coordinates printed on the photo…", busy: true },
  "gps-reading": { text: "Getting this device's current location (allow location access if asked)…", busy: true },
  photo: { text: "Location read from the photo's GPS data", dot: "#22c55e" },
  gps: { text: "Location taken from this device's GPS", dot: "#22c55e" },
  ocr: { text: "Location read from the coordinates printed on the photo", dot: "#22c55e" },
  manual: { text: "No location found in this photo. Enter the address below.", dot: "#eab308" },
};

const SEARCH_TEXT = {
  found: "Coordinates found for this address. Check that they look right.",
  notfound: "This address couldn't be found on the map. Add more detail, or keep it as written.",
  failed: "The address search isn't available right now. The address will be saved as written.",
};

// Where a locked report's location came from.
const LOCKED_SOURCE = {
  photo: "From the photo's GPS data",
  ocr: "From the coordinates printed on the photo",
  gps: "From this device's GPS",
  manual: "From the address you entered",
};

function Box({ label, value, onChange, readOnly, placeholder, mono = false, locked = false }) {
  return (
    <label
      className={`block rounded-[16px] border px-4 py-3 transition-colors ${
        locked ? "border-border/50 bg-muted/60 text-foreground/75" : "border-border/70 bg-background/60 focus-within:border-primary"
      }`}
    >
      <span className="block text-[11px] font-medium text-muted-foreground">{label}</span>
      <input
        value={value}
        readOnly={readOnly || locked}
        disabled={locked}
        onChange={(event) => onChange?.(event.target.value)}
        placeholder={placeholder}
        className={`mt-0.5 w-full bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-muted-foreground/60 ${mono ? "tabular-nums" : ""} ${readOnly ? "cursor-default" : ""}`}
      />
    </label>
  );
}

export default function LocationPanel({
  status, lat, lng, area, city, lookingUp, onLatLng, onArea, onCity,
  address, onAddress, onFindAddress, onUseDeviceLocation, addressSearch, disabled,
  locked = false, // after the analysis: the location is fixed and shown read-only
}) {
  if (locked) {
    const show = (v) => (typeof v === "number" ? v.toFixed(6) : v ?? "");
    return (
      <section aria-labelledby="location-heading" className="rw-card rounded-[28px] p-6 sm:p-7">
        <h2 id="location-heading" className="card-title flex items-center gap-2">
          Location
          <Lock className="h-4 w-4 text-muted-foreground" aria-label="locked" />
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {lat !== "" && lat != null ? LOCKED_SOURCE[status] || "Location recorded for this report" : "No location was added for this photo"}
        </p>
        {status === "manual" && address?.trim() ? (
          <p className="mt-4 rounded-[16px] border border-border/50 bg-muted/60 px-4 py-3 text-sm text-foreground/75">{address.trim()}</p>
        ) : null}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Box locked label="Latitude" mono value={show(lat)} placeholder="—" />
          <Box locked label="Longitude" mono value={show(lng)} placeholder="—" />
          <Box locked label="Area" value={area || ""} placeholder="—" />
          <Box locked label="City" value={city || ""} placeholder="—" />
        </div>
      </section>
    );
  }
  const source = SOURCE_TEXT[status] || SOURCE_TEXT.idle;
  const manual = status === "manual";
  const coordsEditable = manual && !disabled;
  const show = (v) => (typeof v === "number" ? v.toFixed(6) : v ?? "");
  const searching = addressSearch === "searching";

  return (
    <section aria-labelledby="location-heading" className="rw-card rounded-[28px] p-6 sm:p-7">
      <h2 id="location-heading" className="card-title">Location</h2>
      <p aria-live="polite" className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
        {source.busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: source.dot }} aria-hidden="true" />
        )}
        {source.text}
      </p>

      {manual ? (
        <div className="mt-5">
          <label htmlFor="location-address" className="text-sm font-semibold">Address</label>
          <textarea
            id="location-address"
            rows={3}
            value={address}
            disabled={disabled}
            maxLength={300}
            onChange={(event) => onAddress(event.target.value)}
            placeholder="Building or landmark, street, area, city, PIN code"
            className="mt-2 w-full resize-none rounded-[16px] border border-border/70 bg-background/60 px-4 py-3 text-sm leading-relaxed outline-none transition-colors focus:border-primary disabled:opacity-60"
          />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onFindAddress}
              disabled={disabled || searching || address.trim().length < 4}
              className="inline-flex items-center gap-2 rounded-full border border-primary/40 px-4 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
              Find coordinates
            </button>
            {onUseDeviceLocation ? (
              <button
                type="button"
                onClick={onUseDeviceLocation}
                disabled={disabled}
                title="Only if you are standing at the damage right now"
                className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-50"
              >
                <LocateFixed className="h-4 w-4" aria-hidden="true" />
                Use my current location
              </button>
            ) : null}
            {SEARCH_TEXT[addressSearch] ? (
              <span className="text-xs text-muted-foreground">{SEARCH_TEXT[addressSearch]}</span>
            ) : null}
          </div>
        </div>
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Box label="Latitude" mono value={show(lat)} readOnly={!coordsEditable} placeholder="—"
          onChange={(v) => onLatLng(v, show(lng))} />
        <Box label="Longitude" mono value={show(lng)} readOnly={!coordsEditable} placeholder="—"
          onChange={(v) => onLatLng(show(lat), v)} />
        <Box label="Area" value={area} readOnly={disabled} onChange={onArea}
          placeholder={lookingUp ? "Looking up…" : "—"} />
        <Box label="City" value={city} readOnly={disabled} onChange={onCity}
          placeholder={lookingUp ? "Looking up…" : "—"} />
      </div>
    </section>
  );
}
