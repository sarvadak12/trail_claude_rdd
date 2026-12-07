/**
 * Reads a location that is printed ON the photo (e.g. by "GPS Map Camera"-style apps),
 * using OCR in the browser (tesseract.js). Nothing is uploaded: the image is read on this device.
 * The OCR engine and its English language data (~4 MB) are downloaded the first time it runs.
 *
 * readStampedLocation(file) -> { lat, lng, area, city, text } or null
 * parseStampText(text)      -> same shape, from OCR text (pure; unit-tested)
 */

const LAT_MAX = 90;
const LNG_MAX = 180;

function toNumber(raw) {
  if (raw == null) return null;
  const n = Number(String(raw).replace(",", ".").replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function signed(value, hemisphere, negativeLetter) {
  if (value == null) return null;
  return hemisphere && hemisphere.toUpperCase() === negativeLetter ? -Math.abs(value) : value;
}

function valid(lat, lng) {
  return lat != null && lng != null && Math.abs(lat) <= LAT_MAX && Math.abs(lng) <= LNG_MAX && !(lat === 0 && lng === 0);
}

/** Pull coordinates out of OCR text. Handles "Lat 18.52° Long 73.85°", "18.52, 73.85" and DMS. */
function parseCoords(text) {
  const t = text
    .replace(/[º˚°]/g, "°")
    .replace(/[‘’′]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/\s+/g, " ");

  // 1) Labelled: "Lat 18.520430° Long 73.856743°", "Latitude: 18.52 N Longitude: 73.85 E"
  let m = t.match(
    /lat(?:itude)?\.?\s*[:=]?\s*(-?\d{1,2}[.,]\d{2,})\s*°?\s*([NS])?\b[\s,;|/]*(?:long|lng|lon)(?:gitude)?\.?\s*[:=]?\s*(-?\d{1,3}[.,]\d{2,})\s*°?\s*([EW])?/i
  );
  if (m) {
    const lat = signed(toNumber(m[1]), m[2], "S");
    const lng = signed(toNumber(m[3]), m[4], "W");
    if (valid(lat, lng)) return { lat, lng };
  }

  // 2) Degrees-minutes-seconds: 18°31'13.5"N 73°51'24.3"E
  m = t.match(
    /(\d{1,2})°\s*(\d{1,2})'\s*(\d{1,2}(?:[.,]\d+)?)"?\s*([NS])[\s,;]*(\d{1,3})°\s*(\d{1,2})'\s*(\d{1,2}(?:[.,]\d+)?)"?\s*([EW])/i
  );
  if (m) {
    const dms = (d, mi, s) => toNumber(d) + toNumber(mi) / 60 + toNumber(s) / 3600;
    const lat = signed(dms(m[1], m[2], m[3]), m[4], "S");
    const lng = signed(dms(m[5], m[6], m[7]), m[8], "W");
    if (valid(lat, lng)) return { lat, lng };
  }

  // 3) OCR often garbles the "Lat" label ("Wat", "lat", "Latltude"), so also accept
  //    "<number> ... Long <number>" with no readable latitude label.
  m = t.match(/(-?\d{1,2}[.,]\d{4,})\s*°?\s*([NS])?\s*[,;|/]?\s*(?:long|lng|lon)\w*\.?\s*[:=]?\s*(-?\d{1,3}[.,]\d{4,})\s*°?\s*([EW])?/i);
  if (m) {
    const lat = signed(toNumber(m[1]), m[2], "S");
    const lng = signed(toNumber(m[3]), m[4], "W");
    if (valid(lat, lng)) return { lat, lng };
  }

  // 4) Bare pair with hemispheres or 4+ decimals: "18.520430 N, 73.856743 E" / "18.520430, 73.856743"
  m = t.match(/(-?\d{1,2}[.,]\d{4,})\s*°?\s*([NS])?\s*[,;|/\s]\s*(-?\d{1,3}[.,]\d{4,})\s*°?\s*([EW])?/i);
  if (m) {
    const lat = signed(toNumber(m[1]), m[2], "S");
    const lng = signed(toNumber(m[3]), m[4], "W");
    if (valid(lat, lng)) return { lat, lng };
  }
  return null;
}

const COUNTRY = /\b(india|bharat)\b/i;
const PIN = /\b\d{6}\b/;              // Indian postal code
const PLUS_CODE = /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i;
const NOISE = /^(lat|long|lng|gmt|date|time|note|captured|by )|\d{1,2}[/:-]\d{1,2}[/:-]\d{2,4}|\b(am|pm)\b/i;

/** Pull area and city out of the address lines of a stamp. */
function parseAddress(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/[|_~^*#@]+/g, " ").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 3 && /[a-z]{3}/i.test(l) && !NOISE.test(l));

  // Lines naming the country or a PIN code: the longest is the full address,
  // the shortest is the title line ("Pune, Maharashtra, India").
  const parts = (l) => l.split(",").length;
  const candidates = lines.filter((l) => PIN.test(l) || COUNTRY.test(l));
  const addressLine =
    candidates.find((l) => PIN.test(l)) || [...candidates].sort((x, y) => parts(y) - parts(x)).find((l) => parts(l) >= 4) || null;
  const titleLine =
    candidates
      .filter((l) => l !== addressLine && COUNTRY.test(l) && !PIN.test(l) && !PLUS_CODE.test(l))
      .sort((x, y) => parts(x) - parts(y))[0] || null;

  let city = "";
  if (titleLine) city = titleLine.split(",")[0].trim();

  let area = "";
  if (addressLine) {
    const pieces = addressLine
      .replace(PLUS_CODE, "")
      .split(",")
      .map((p) => p.replace(PIN, "").replace(/[^\p{L}\p{N}\s.'-]/gu, " ").replace(/\b(india|bharat)\b/gi, "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    // Drop the state (last remaining part) and the city if present.
    if (pieces.length > 1) pieces.pop();
    if (!city && pieces.length > 1) city = pieces[pieces.length - 1];
    area = pieces.filter((p) => p.toLowerCase() !== city.toLowerCase()).slice(0, 3).join(", ");
  }
  return { area, city };
}

export function parseStampText(text) {
  if (!text || typeof text !== "string") return null;
  const coords = parseCoords(text);
  const { area, city } = parseAddress(text);
  if (!coords && !area && !city) return null;
  return { lat: coords?.lat ?? null, lng: coords?.lng ?? null, area, city, text };
}

/* ── browser side ──────────────────────────────────────────────────────── */

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The image could not be read."));
    };
    img.src = url;
  });
}

/** Crop (as fractions of the height), upscale and boost contrast so small stamp text reads well. */
function prepare(img, top, bottom) {
  const sy = Math.round(img.naturalHeight * top);
  const sh = Math.round(img.naturalHeight * (bottom - top));
  const scale = Math.min(2.5, Math.max(1, 1800 / img.naturalWidth));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, sy, img.naturalWidth, sh, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    const g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    const c = Math.max(0, Math.min(255, (g - 128) * 1.6 + 128));
    px[i] = px[i + 1] = px[i + 2] = c;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * OCR the photo and return the printed location, or null.
 * Tries the bottom of the image first (where stamps usually are), then the top, then the whole image.
 */
export async function readStampedLocation(file) {
  if (!file || typeof document === "undefined") return null;
  const { createWorker } = await import("tesseract.js");
  const { img, url } = await loadImage(file);
  const worker = await createWorker("eng");
  let best = null;
  try {
    for (const [top, bottom] of [[0.55, 1], [0, 0.4], [0, 1]]) {
      const { data } = await worker.recognize(prepare(img, top, bottom));
      const parsed = parseStampText(data?.text || "");
      if (parsed?.lat != null) return parsed;
      if (parsed && !best) best = parsed;
    }
    return best;
  } finally {
    URL.revokeObjectURL(url);
    await worker.terminate();
  }
}
