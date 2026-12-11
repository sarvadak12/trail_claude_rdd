/**
 * Reads the location that is printed ON a photo by geotag camera apps ("GPS Map Camera" and similar),
 * using OCR in the browser (tesseract.js). Nothing is uploaded: the image is read on this device.
 * The OCR engine and its English data (~4 MB) are downloaded the first time it runs.
 *
 * GPS Map Camera stamp (bottom of the photo, white text on a dark box):
 *     Pune, Maharashtra, India                                   <- title: City, State, Country
 *     6, Sinhgad Rd, Nanded Fata, Pandurang Industrial           <- full address, often wrapped
 *     Area, Shivane, Pune, Maharashtra 411041, India                 over two lines
 *     Lat 18.464608° Long 73.81588°
 *     Friday, 09/10/2026 05:34 PM GMT +05:30
 *
 * readStampedLocation(file) -> { lat, lng, area, city, locality, road, state, pincode, address, text } or null
 * parseStampText(text)      -> same shape, from OCR text (pure; tested in ocrLocation.test.mjs)
 */

const INDIAN_STATES = [
  "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chhattisgarh", "goa", "gujarat", "haryana",
  "himachal pradesh", "jharkhand", "karnataka", "kerala", "madhya pradesh", "maharashtra", "manipur",
  "meghalaya", "mizoram", "nagaland", "odisha", "orissa", "punjab", "rajasthan", "sikkim", "tamil nadu",
  "telangana", "tripura", "uttar pradesh", "uttarakhand", "west bengal", "delhi", "jammu and kashmir",
  "ladakh", "puducherry", "chandigarh", "andaman and nicobar islands", "lakshadweep",
  "dadra and nagar haveli and daman and diu",
];
const COUNTRY = /\b(india|bharat)\b/i;
const PIN = /\b[1-9]\d{5}\b/;                                   // Indian PIN code
const PLUS_CODE = /\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i;
const ROAD = /\b(rd|road|marg|path|street|st|lane|ln|highway|hwy|nh|sh|bypass|expressway|chowk|flyover|bridge)\b\.?/i;
const DATE_OR_TIME = /\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*\d{2,4}|\b\d{1,2}:\d{2}\b|\bgmt\b|\b(am|pm)\b/i;
const APP_NAME = /gps\s*map\s*camera|timestamp\s*camera|geo\s*tag|note\s*cam|open\s*camera/i;
const WEEKDAY = /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*day\b/i;

/* ── coordinates ───────────────────────────────────────────────────────── */

function cleanNumber(raw, maxDecimals) {
  if (raw == null) return null;
  let s = String(raw).replace(/,/g, ".").replace(/[oO]/g, "0").replace(/[lI|]/g, "1").replace(/[^0-9.+-]/g, "");
  const [whole, frac = ""] = s.split(".");
  // Stamps print at most 6 decimals. A 7th+ "digit" is the ° sign read as 0/9/2 by OCR: drop it.
  s = frac ? `${whole}.${frac.slice(0, maxDecimals)}` : whole;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const signed = (v, hemi, neg) => (v == null ? null : hemi && hemi.toUpperCase() === neg ? -Math.abs(v) : v);
const validPair = (lat, lng) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

function normaliseText(text) {
  return String(text)
    .replace(/[º˚°]/g, "°")
    .replace(/[‘’′`]/g, "'")
    .replace(/[“”″]/g, '"')
    .replace(/[ \t]+/g, " ");
}

export function parseCoords(text) {
  const t = normaliseText(text).replace(/\s+/g, " ");
  const NUM = "([-+]?[0-9oO]{1,3}[.,][0-9oOlI|]{2,9})";
  const LAT = "(?:lat(?:itude)?|[li1|][a@]t|wat|iat)";   // OCR variants of "Lat"
  const LNG = "(?:long(?:itude)?|lng|lon|l0ng|1ong|iong)";
  const tries = [
    // "Lat 18.464608° Long 73.81588°", "Latitude: 18.46 N, Longitude: 73.81 E"
    new RegExp(`${LAT}\\.?\\s*[:=]?\\s*${NUM}\\s*°?\\s*(?:([NS])(?![a-z]))?[^0-9]{0,12}?${LNG}\\.?\\s*[:=]?\\s*${NUM}\\s*°?[ \\t]*(?:([EW])(?![a-z]))?`, "i"),
    // label of the latitude unreadable: "<number> ... Long <number>"
    new RegExp(`${NUM}\\s*°?\\s*(?:([NS])(?![a-z]))?[^0-9]{0,6}?${LNG}\\.?\\s*[:=]?\\s*${NUM}\\s*°?[ \\t]*(?:([EW])(?![a-z]))?`, "i"),
  ];
  for (const re of tries) {
    const m = t.match(re);
    if (!m) continue;
    const lat = signed(cleanNumber(m[1], 6), m[2], "S");
    const lng = signed(cleanNumber(m[3], 6), m[4], "W");
    if (validPair(lat, lng)) return { lat, lng };
  }
  // Degrees-minutes-seconds: 18°27'52.6"N 73°48'57.2"E
  const d = t.match(/(\d{1,2})°\s*(\d{1,2})'\s*(\d{1,2}(?:[.,]\d+)?)"?\s*([NS])[\s,;]*(\d{1,3})°\s*(\d{1,2})'\s*(\d{1,2}(?:[.,]\d+)?)"?\s*([EW])/i);
  if (d) {
    const dms = (a, b, c) => Number(a) + Number(b) / 60 + Number(String(c).replace(",", ".")) / 3600;
    const lat = signed(dms(d[1], d[2], d[3]), d[4], "S");
    const lng = signed(dms(d[5], d[6], d[7]), d[8], "W");
    if (validPair(lat, lng)) return { lat, lng };
  }
  // Bare pair: "18.464608, 73.81588" (needs 4+ decimals so dates/times are not matched)
  const b = t.match(/([-+]?\d{1,2}[.,]\d{4,9})\s*°?\s*(?:([NS])(?![a-z]))?\s*[,;/ ]\s*([-+]?\d{1,3}[.,]\d{4,9})\s*°?[ \t]*(?:([EW])(?![a-z]))?/i);
  if (b) {
    const lat = signed(cleanNumber(b[1], 6), b[2], "S");
    const lng = signed(cleanNumber(b[3], 6), b[4], "W");
    if (validPair(lat, lng)) return { lat, lng };
  }
  return null;
}

/* ── address ───────────────────────────────────────────────────────────── */

function cleanLine(line) {
  return line
    .replace(/[|_~^*#@=«»<>{}[\]\\]+/g, " ")
    .replace(/^[^A-Za-z0-9]+/, "")                 // stray symbols before the text
    .replace(/^[a-z]{1,3}\s+(?=[A-Z0-9])/, "")     // OCR noise like "ag Area, ..." from the map thumbnail
    .replace(/[^A-Za-z0-9)]+$/, "")                // stray symbols after the text
    .replace(/\s+/g, " ")
    .trim();
}

const isCoordLine = (l) => /\b(lat|long|lng|latitude|longitude)\b/i.test(l) && /\d[.,]\d{3}/.test(l);
const isNoise = (l) => !/[a-z]{3}/i.test(l) || APP_NAME.test(l) || DATE_OR_TIME.test(l) || WEEKDAY.test(l) || isCoordLine(l);

function stateOf(part) {
  const p = part.toLowerCase().replace(PIN, "").trim();
  return INDIAN_STATES.find((s) => p === s || p.startsWith(s + " ") || p.endsWith(" " + s)) || null;
}

/** A place name that looks like real words, not OCR noise: every word Title-case, CAPS (2-5) or a number. */
export function cleanName(s) {
  const words = String(s || "").trim().split(/\s+/).filter(Boolean);
  return words.length > 0 && words.length <= 4 &&
    words.every((w) => /^[A-Z][a-z]+(?:[-'][A-Za-z]+)*\.?$/.test(w) || /^[A-Z]{2,5}$/.test(w) || /^\d+[A-Za-z]?$/.test(w) || /^(Rd|St|Nagar|Marg)\.?$/.test(w));
}

const titleCase = (s) => s.replace(/\b([a-z])/g, (c) => c.toUpperCase());

/**
 * Title line: "City, State, Country" (2-4 short parts, names the country or a state, no digits).
 * Address: the lines after the title up to the coordinates, joined. A line that does not end in a
 * comma continues on the next line ("Pandurang Industrial" + "Area" = "Pandurang Industrial Area").
 */
export function parseAddress(text) {
  let raw = normaliseText(text).split(/\r?\n/).map(cleanLine).filter((l) => l.length > 2);
  // The address always comes before the coordinates line; anything after it (date, map noise) is ignored.
  const coordAt = raw.findIndex(isCoordLine);
  if (coordAt > 0) raw = raw.slice(0, coordAt);
  const lines = raw.filter((l) => !isNoise(l));
  const isTitle = (l) => {
    const parts = l.split(",").map((p) => p.trim()).filter(Boolean);
    return parts.length >= 2 && parts.length <= 4 && !/\d/.test(l) && (COUNTRY.test(l) || parts.some(stateOf));
  };
  const titleIdx = lines.findIndex(isTitle);
  const title = titleIdx >= 0 ? lines[titleIdx] : null;
  // Address lines: everything after the title (noise already removed); with no title, lines that look like an address.
  const body = titleIdx >= 0
    ? lines.slice(titleIdx + 1)
    : lines.filter((l) => l.includes(",") || PIN.test(l) || COUNTRY.test(l));
  // Join wrapped address lines (keep only lines that look like address text: commas, PIN, state or country).
  let address = "";
  for (const l of body) {
    if (!address) address = l;
    else address = `${address} ${l}`;   // "…Pandurang Industrial" + "Area, Shivane…" -> one address
  }
  address = address.replace(/\s+,/g, ",").replace(/,\s*,/g, ",").replace(/\s+/g, " ").trim();

  let city = "", state = "", pincode = "";
  if (title) {
    const t = title.split(",").map((p) => p.trim()).filter(Boolean);
    city = t[0] && !stateOf(t[0]) && !COUNTRY.test(t[0]) ? t[0] : "";
    state = t.map(stateOf).find(Boolean) || "";
  }
  const pin = address.match(PIN);
  if (pin) pincode = pin[0];

  let parts = address
    .replace(PLUS_CODE, "")
    .split(",")
    .map((p) => p.replace(PIN, "").replace(COUNTRY, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const stateIdx = parts.findIndex(stateOf);
  if (stateIdx >= 0) {
    state = state || stateOf(parts[stateIdx]);
    // The city written in the address ("..., Pune, Maharashtra 411041") is more reliable than the
    // title line, which can pick up OCR noise in front of it ("Rk AMER Ote Pune").
    const addrCity = stateIdx > 0 ? parts[stateIdx - 1] : "";
    if (addrCity && cleanName(addrCity) && (!city || city.toLowerCase().endsWith(addrCity.toLowerCase()) || !cleanName(city))) city = addrCity;
    parts = parts.slice(0, stateIdx);
  }
  if (city && !cleanName(city)) {
    const words = city.split(" "); city = words.slice(-1)[0];       // keep the last word of a noisy title
  }
  // OCR noise before the house number ("tb wie 6, Sinhgad Rd"): drop everything up to the number.
  if (parts.length && /\b\d+[a-z]?$/i.test(parts[0]) && parts[0].split(" ").length > 1) parts[0] = parts[0].replace(/^.*\b(\d+[a-z]?)$/i, "$1");
  // Remove the city (and anything after it) from the area parts.
  const cityIdx = city ? parts.map((p) => p.toLowerCase()).lastIndexOf(city.toLowerCase()) : -1;
  if (cityIdx >= 0) parts = parts.slice(0, cityIdx);
  // Drop house / plot numbers ("6", "Plot 12", "S. No. 45/2") at the start.
  while (parts.length && /^(plot|flat|shop|s\.?\s*no\.?|sr\.?\s*no\.?|no\.?|#)?\s*[\d/-]+[a-z]?$/i.test(parts[0])) parts.shift();

  const road = parts.find((p) => ROAD.test(p)) || "";
  const locality = parts.length ? parts[parts.length - 1] : "";
  return {
    area: parts.join(", "),
    locality,
    road,
    city: city ? titleCase(city) : "",
    state: state ? titleCase(state) : "",
    pincode,
    address: address || title || "",
  };
}

export function parseStampText(text) {
  if (!text || typeof text !== "string") return null;
  const coords = parseCoords(text);
  const addr = parseAddress(text);
  if (!coords && !addr.area && !addr.city) return null;
  return { lat: coords?.lat ?? null, lng: coords?.lng ?? null, ...addr, text };
}

/** True when a reading is complete and clean: no need for more OCR passes. */
export function stampLooksRight(r) {
  if (!r || r.lat == null || !r.city || !r.pincode || !r.area || !cleanName(r.city)) return false;
  return r.area.split(",").map((p) => p.trim()).every((p) => cleanName(p) || /^\d+[A-Za-z]?$/.test(p));
}

/** Combine several readings: for each field, the value most passes agree on (ties: the most complete reading). */
export function voteStamps(readings) {
  const rs = readings.filter(Boolean).sort((a, b) => stampScore(b) - stampScore(a));
  if (!rs.length) return null;
  const pick = (key, ok = () => true) => {
    const counts = new Map();
    for (const r of rs) {
      const v = key === "coords" ? (r.lat != null ? `${r.lat},${r.lng}` : null) : r[key];
      if (v && ok(v, r)) counts.set(v, (counts.get(v) || 0) + 1);
    }
    let best = null, n = 0;
    for (const [v, c] of counts) if (c > n) { best = v; n = c; }   // Map keeps insertion order: ties go to the most complete
    return best;
  };
  const coords = pick("coords");
  const out = { ...rs[0] };
  if (coords) { const [a, b] = coords.split(","); out.lat = Number(a); out.lng = Number(b); }
  out.city = pick("city", (v) => cleanName(v)) || out.city;
  out.area = pick("area", (v) => v.split(",").every((p) => cleanName(p.trim()))) || pick("area") || out.area;
  for (const k of ["locality", "road", "state", "pincode", "address"]) out[k] = pick(k) || out[k];
  return out;
}

/** How complete a reading is (used to pick the best of several OCR passes). */
export function stampScore(r) {
  if (!r) return 0;
  return (r.lat != null ? 4 : 0) + (r.city ? 2 : 0) + (r.area ? 2 : 0) + (r.pincode ? 1 : 0) + (r.state ? 1 : 0);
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

/**
 * Find the stamp's text box: the widest dark-grey block in the lower part of the photo (the map thumbnail
 * beside it is a separate, narrower block). Returns fractions {x0, y0, x1, y1} or null.
 */
export function findStampBox(img) {
  const W0 = img.naturalWidth, H0 = img.naturalHeight;
  const s = Math.min(1, 600 / W0);                       // analyse a small copy: fast and enough
  const W = Math.max(1, Math.round(W0 * s)), H = Math.max(1, Math.round(H0 * s));
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const yStart = Math.round(H * 0.45), h = H - yStart;
  const px = ctx.getImageData(0, yStart, W, h).data;
  const dark = new Uint8Array(W * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
    dark[j] = mx < 110 && mx - mn < 40 ? 1 : 0;
  }
  const runs = (vals, thr, gap) => {
    const out = []; let start = null, last = null;
    vals.forEach((v, i) => {
      if (v > thr) { if (start === null) start = i; last = i; }
      else if (start !== null && i - last > gap) { out.push([start, last + 1]); start = null; }
    });
    if (start !== null) out.push([start, last + 1]);
    return out;
  };
  const widest = (r) => r.reduce((a, b) => (b[1] - b[0] > a[1] - a[0] ? b : a));
  const rowFrac = (x0, x1) => Array.from({ length: h }, (_, y) => {
    let c = 0; for (let x = x0; x < x1; x++) c += dark[y * W + x]; return c / Math.max(1, x1 - x0);
  });
  let rr = runs(rowFrac(0, W), 0.25, Math.round(0.02 * H));
  if (!rr.length) return null;
  const ys = widest(rr);
  const colFrac = Array.from({ length: W }, (_, x) => {
    let c = 0; for (let y = ys[0]; y < ys[1]; y++) c += dark[y * W + x]; return c / Math.max(1, ys[1] - ys[0]);
  });
  const cr = runs(colFrac, 0.5, Math.round(0.005 * W));
  if (!cr.length) return null;
  const xs = widest(cr);
  rr = runs(rowFrac(xs[0], xs[1]), 0.35, Math.round(0.03 * H));
  const ys2 = rr.length ? widest(rr) : ys;
  if (xs[1] - xs[0] < 0.3 * W || ys2[1] - ys2[0] < 0.04 * H) return null;
  return { x0: xs[0] / W, y0: (ys2[0] + yStart) / H, x1: xs[1] / W, y1: (ys2[1] + yStart) / H };
}

/**
 * Crop the stamp area, enlarge it to ~2400 px wide (small stamp text reads far better), grey it,
 * stretch the contrast (1st-99th percentile) and optionally invert (stamps are white text on a dark box).
 */
function prepare(img, box, invert) {
  const W = img.naturalWidth, H = img.naturalHeight;
  const sx = Math.round(W * box.x0), sy = Math.round(H * box.y0);
  const sw = Math.max(1, Math.round(W * (box.x1 - box.x0))), sh = Math.max(1, Math.round(H * (box.y1 - box.y0)));
  const scale = Math.min(4, Math.max(1, 1400 / sw));   // ~1400 px wide: accurate and fast
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  const hist = new Uint32Array(256);
  const grey = new Uint8ClampedArray(px.length / 4);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const g = (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) | 0;
    grey[j] = g; hist[g]++;
  }
  const n = grey.length; let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.01) { hi = v; break; } }
  const span = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    let c = ((grey[j] - lo) * 255) / span;
    if (invert) c = 255 - c;
    px[i] = px[i + 1] = px[i + 2] = c;
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/* One OCR engine, created once and kept: loading it takes longer than reading a photo. */
let workerPromise = null;
function getWorker() {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const w = await createWorker("eng");
      await w.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" }); // one block of text
      return w;
    })().catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

/** Throw away the OCR engine (e.g. after it got stuck); the next read starts a fresh one. */
export function resetStampReader() {
  const old = workerPromise;
  workerPromise = null;
  if (old) old.then((w) => w.terminate()).catch(() => {});
}

/** readStampedLocation with a time limit: a stuck OCR engine must never block the upload page. */
export async function readStampedLocationWithin(file, ms = 12000) {
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve("timeout"), ms); });
  try {
    const result = await Promise.race([readStampedLocation(file), timeout]);
    if (result === "timeout") {
      resetStampReader();
      return null;
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

/** Start loading the OCR engine in the background (call when the upload page opens). */
export function warmUpStampReader() {
  if (typeof document !== "undefined") getWorker().catch(() => {});
}

/**
 * OCR the photo and return the printed location, or null.
 * First pass reads only the stamp's text box (usually all that is needed, about a second);
 * further passes run only when that is not enough.
 */
/** OCR text built only from words the engine is reasonably sure of (map/road texture reads as low-confidence noise). */
async function confidentText(worker, canvas, minConf = 30) {
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: true });
  const lines = [];
  for (const b of data?.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const words = (l.words || []).filter((w) => (w.confidence ?? 100) >= minConf).map((w) => w.text);
    if (words.length) lines.push(words.join(" "));
  }
  return lines.length ? lines.join("\n") : data?.text || "";
}

export async function readStampedLocation(file) {
  if (!file || typeof document === "undefined") return null;
  const [{ img, url }, worker] = await Promise.all([loadImage(file), getWorker()]);
  const box = findStampBox(img);
  const passes = [
    ...(box ? [[box, true]] : []),
    [{ x0: 0.25, y0: 0.72, x1: 1, y1: 1 }, true],      // GPS Map Camera: text box right of the map thumbnail
    ...(box ? [[box, false]] : []),
    [{ x0: 0, y0: 0.65, x1: 1, y1: 1 }, true],
    [{ x0: 0, y0: 0, x1: 1, y1: 0.35 }, true],          // stamps printed at the top
  ];
  const readings = [];
  try {
    for (const [area, invert] of passes) {
      const parsed = parseStampText(await confidentText(worker, prepare(img, area, invert)));
      if (parsed) readings.push(parsed);
      if (readings.length === 1 && stampLooksRight(parsed)) return parsed;   // usual case: one pass, about a second
      if (readings.length >= 3 && readings.filter(stampLooksRight).length >= 2) break;
    }
    return voteStamps(readings);
  } finally {
    URL.revokeObjectURL(url);
  }
}
