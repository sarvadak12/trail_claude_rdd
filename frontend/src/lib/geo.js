/**
 * Location helpers for the RoadWatch upload flow.
 *
 * Coordinates only ever come from one of:
 *   - GPS EXIF metadata read locally from the chosen image file (the file never leaves the browser)
 *   - the browser Geolocation API (after an explicit click)
 *   - coordinates the user typed in
 * The only network call is the optional area-name lookup (OpenStreetMap Nominatim), which sends
 * the coordinates alone; the upload page says so wherever it is used.
 */

/* ───────────────────────── Sources (match the DB comments) ─────────────── */

export const LOCATION_SOURCES = {
  browser_gps: {
    label: "Current location (browser GPS)",
    short: "Browser location",
    authenticity: "verified_gps",
  },
  exif_gps: {
    label: "Image metadata (EXIF GPS)",
    short: "Image metadata",
    authenticity: "exif_unverified",
  },
  photo_ocr: {
    label: "Text printed on the photo (OCR)",
    short: "Photo text",
    authenticity: "ocr_unverified",
  },
  manual_location: {
    label: "Entered manually",
    short: "Manual entry",
    authenticity: "manual_unverified",
  },
  location_unavailable: {
    label: "No location attached",
    short: "No location",
    authenticity: "no_location",
  },
};

export function locationSourceLabel(source) {
  return LOCATION_SOURCES[source]?.label ?? null;
}

/* ───────────────────────── Validation / formatting ─────────────────────── */

export function parseCoordinate(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(",", ".");
  if (trimmed === "" || !/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Returns { ok: true, lat, lng } or { ok: false, error }. */
export function validateCoords(latValue, lngValue) {
  const lat = parseCoordinate(latValue);
  const lng = parseCoordinate(lngValue);
  if (lat === null || lng === null) {
    return { ok: false, error: "Enter both latitude and longitude as plain numbers, e.g. 18.5204 and 73.8567." };
  }
  if (lat < -90 || lat > 90) return { ok: false, error: "Latitude must be between -90 and 90." };
  if (lng < -180 || lng > 180) return { ok: false, error: "Longitude must be between -180 and 180." };
  return { ok: true, lat, lng };
}

export function formatCoords(lat, lng, digits = 5) {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  return `${lat.toFixed(digits)}, ${lng.toFixed(digits)}`;
}

/* ───────────────────────── Browser geolocation ─────────────────────────── */

export class LocationError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = "LocationError";
    this.kind = kind; // unsupported | insecure | denied | unavailable | timeout
  }
}

export const LOCATION_MESSAGES = {
  unsupported: "This browser doesn't support location. You can enter coordinates manually or skip location.",
  insecure:
    "Browsers only share location on secure (https) pages, and this page isn't one. You can enter coordinates manually or skip location.",
  denied:
    "Location permission was denied, so nothing was shared. You can continue without a location, or enter coordinates manually.",
  unavailable:
    "Your device couldn't work out its position (GPS or network location may be off). Try again, enter coordinates manually, or skip location.",
  timeout: "Finding your position took too long. Try again, enter coordinates manually, or skip location.",
};

/**
 * Must only be called from a click handler. Resolves { lat, lng, accuracy }.
 */
export function requestCurrentPosition({ timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      reject(new LocationError("insecure", LOCATION_MESSAGES.insecure));
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new LocationError("unsupported", LOCATION_MESSAGES.unsupported));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const check = validateCoords(latitude, longitude);
        if (!check.ok) {
          reject(new LocationError("unavailable", LOCATION_MESSAGES.unavailable));
          return;
        }
        resolve({
          lat: check.lat,
          lng: check.lng,
          accuracy: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy : null,
        });
      },
      (error) => {
        // 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT
        const kind = error?.code === 1 ? "denied" : error?.code === 3 ? "timeout" : "unavailable";
        reject(new LocationError(kind, LOCATION_MESSAGES[kind]));
      },
      { enableHighAccuracy: true, timeout, maximumAge: 0 }
    );
  });
}

/* ───────────────────────── EXIF GPS reader (JPEG) ──────────────────────── */

const EXIF_HEAD_BYTES = 256 * 1024; // EXIF always sits near the start of the file

function readRationalTriplet(view, offset, little) {
  const parts = [];
  for (let index = 0; index < 3; index += 1) {
    const numerator = view.getUint32(offset + index * 8, little);
    const denominator = view.getUint32(offset + index * 8 + 4, little);
    // Some phones write unused minutes/seconds as 0/0. That is zero, not "no GPS".
    // Degrees must be real, and a non-zero numerator over 0 is genuinely broken.
    if (!denominator) {
      if (index > 0 && numerator === 0) {
        parts.push(0);
        continue;
      }
      return null;
    }
    parts.push(numerator / denominator);
  }
  return parts;
}

function dmsToDecimal([degrees, minutes, seconds]) {
  return degrees + minutes / 60 + seconds / 3600;
}

function readAscii(view, offset, length) {
  let text = "";
  for (let index = 0; index < length; index += 1) {
    const code = view.getUint8(offset + index);
    if (code === 0) break;
    text += String.fromCharCode(code);
  }
  return text;
}

function parseGpsFromTiff(view, tiffStart) {
  const byteOrder = view.getUint16(tiffStart);
  const little = byteOrder === 0x4949;
  if (!little && byteOrder !== 0x4d4d) return null;
  if (view.getUint16(tiffStart + 2, little) !== 42) return null;

  const readEntries = (ifdOffset) => {
    const start = tiffStart + ifdOffset;
    if (start < 0 || start + 2 > view.byteLength) return [];
    const count = view.getUint16(start, little);
    const entries = [];
    for (let index = 0; index < count; index += 1) {
      const entry = start + 2 + index * 12;
      if (entry + 12 > view.byteLength) break;
      entries.push({
        tag: view.getUint16(entry, little),
        type: view.getUint16(entry + 2, little),
        count: view.getUint32(entry + 4, little),
        valuePos: entry + 8,
      });
    }
    return entries;
  };

  const ifd0 = readEntries(view.getUint32(tiffStart + 4, little));
  const gpsPointer = ifd0.find((entry) => entry.tag === 0x8825);
  if (!gpsPointer) return null;

  const gpsEntries = readEntries(view.getUint32(gpsPointer.valuePos, little));
  const byTag = (tag) => gpsEntries.find((entry) => entry.tag === tag);

  const latRef = byTag(1);
  const lat = byTag(2);
  const lngRef = byTag(3);
  const lng = byTag(4);
  if (!latRef || !lat || !lngRef || !lng) return null;
  if (lat.type !== 5 || lng.type !== 5 || lat.count !== 3 || lng.count !== 3) return null;

  const latParts = readRationalTriplet(view, tiffStart + view.getUint32(lat.valuePos, little), little);
  const lngParts = readRationalTriplet(view, tiffStart + view.getUint32(lng.valuePos, little), little);
  if (!latParts || !lngParts) return null;

  const latSign = readAscii(view, latRef.valuePos, 2).toUpperCase() === "S" ? -1 : 1;
  const lngSign = readAscii(view, lngRef.valuePos, 2).toUpperCase() === "W" ? -1 : 1;

  return { lat: latSign * dmsToDecimal(latParts), lng: lngSign * dmsToDecimal(lngParts) };
}

/**
 * Reads GPS coordinates from a JPEG's EXIF block. Returns { lat, lng } or null.
 * Other formats (PNG, WebP, HEIC) return null — they are not parsed here.
 * Never throws, never uploads anything.
 */
export async function readExifGps(file) {
  try {
    if (!file || typeof file.slice !== "function") return null;
    const buffer = await file.slice(0, EXIF_HEAD_BYTES).arrayBuffer();
    const view = new DataView(buffer);
    if (view.byteLength < 12 || view.getUint16(0) !== 0xffd8) return null;

    let offset = 2;
    while (offset + 4 <= view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const marker = view.getUint8(offset + 1);
      if (marker === 0xda || marker === 0xd9) break; // start of scan / end of image
      const length = view.getUint16(offset + 2);
      if (marker === 0xe1 && readAscii(view, offset + 4, 4) === "Exif") {
        const found = parseGpsFromTiff(view, offset + 10);
        if (!found) return null;
        const check = validateCoords(found.lat, found.lng);
        if (!check.ok) return null;
        // 0,0 is what many cameras write when they have no fix. Treat as "no location".
        if (check.lat === 0 && check.lng === 0) return null;
        return { lat: check.lat, lng: check.lng };
      }
      if (length < 2) break;
      offset += 2 + length;
    }
    return null;
  } catch {
    return null;
  }
}

/* ───────────────────────── Optional place-name lookup ──────────────────── */

/**
 * Optional, user-triggered. Sends the coordinates to OpenStreetMap Nominatim,
 * so the UI must make that clear before calling it.
 */
export async function suggestPlaceName(lat, lng, signal) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=17`,
    { headers: { "Accept-Language": "en" }, signal }
  );
  if (!response.ok) throw new Error("The place-name lookup failed.");
  const json = await response.json();
  return typeof json?.display_name === "string" ? json.display_name : null;
}

/**
 * Area and city for a pair of coordinates, e.g. { area: "FC Road, Shivajinagar", city: "Pune" },
 * plus the separate address parts (road, locality, district, state, postcode, fullAddress).
 * Sends only the coordinates to OpenStreetMap Nominatim. Returns null when nothing is found.
 */
export async function lookupArea(lat, lng, signal) {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=17&addressdetails=1`,
    { headers: { "Accept-Language": "en" }, signal }
  );
  if (!response.ok) throw new Error("The area lookup failed.");
  const json = await response.json();
  if (!json || json.error) return null;
  const a = json.address || {};
  const road = a.road || a.pedestrian || a.highway || "";
  const locality = a.neighbourhood || a.suburb || a.quarter || a.city_district || a.village || "";
  const area = [...new Set([road, locality].filter(Boolean))].join(", ");
  const city = a.city || a.town || a.municipality || a.county || a.state_district || a.state || "";
  if (!area && !city) return null;
  // `road` here is an address-lookup result, not an OpenStreetMap road-segment match:
  // the server does the segment match and records which one the final name came from.
  return {
    area,
    city,
    road,
    locality,
    district: a.state_district || a.county || "",
    state: a.state || "",
    postcode: a.postcode || "",
    fullAddress: typeof json.display_name === "string" ? json.display_name : "",
  };
}

/**
 * Coordinates for a typed address, e.g. "Shop 4, FC Road, Shivajinagar, Pune 411005".
 * Sends only the address text to OpenStreetMap Nominatim. Returns null when nothing matches.
 */
export async function geocodeAddress(query, signal) {
  const q = String(query || "").trim();
  if (q.length < 4) return null;
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&addressdetails=1`,
    { headers: { "Accept-Language": "en" }, signal }
  );
  if (!response.ok) throw new Error("The address lookup failed.");
  const results = await response.json();
  const hit = Array.isArray(results) ? results[0] : null;
  if (!hit) return null;
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const a = hit.address || {};
  const area = [...new Set([a.road || a.pedestrian, a.neighbourhood || a.suburb || a.quarter || a.village].filter(Boolean))].join(", ");
  const city = a.city || a.town || a.municipality || a.county || a.state_district || a.state || "";
  return { lat, lng, area, city };
}
