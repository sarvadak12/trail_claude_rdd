import { supabase } from "@/lib/supabaseClient";
import { normalizeDamageKey } from "@/lib/roadwatch";

/**
 * RoadWatch API service — wired to the real Supabase schema.
 *
 * Tables used:
 *   profiles            – user metadata (id mirrors auth.users.id)
 *   road_areas          – spatial clusters
 *   road_reports        – one row per inspection
 *   damage_detections   – YOLO detections belonging to a report
 *   quality_history     – score timeline per road_area
 *   notifications       – (added separately, not in original schema)
 *
 * Python backend (YOLO) at VITE_API_BASE_URL handles /predict only.
 */

/* ─────────────────────────── Python backend helpers ────────────────────── */

const RAW_BASE = String(import.meta.env.VITE_API_BASE_URL ?? "").trim();
export const API_BASE_URL = RAW_BASE ? RAW_BASE.replace(/\/+$/, "") : "";
export const API_CONFIGURED = Boolean(API_BASE_URL);

export class ApiError extends Error {
  constructor(message, info = {}) {
    super(message);
    this.name = "ApiError";
    this.kind = info.kind || "http";
    this.status = info.status ?? null;
    this.path = info.path || "";
  }
}

async function backendRequest(path, { method = "POST", formData, signal } = {}) {
  if (!API_CONFIGURED) {
    throw new ApiError(
      "The RoadWatch analysis backend is not connected. Set VITE_API_BASE_URL in your .env.local.",
      { kind: "unconfigured", path }
    );
  }
  let response;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const headers = { Accept: "application/json" };
    if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
    response = await fetch(`${API_BASE_URL}${path}`, { method, headers, body: formData, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError("Could not reach the analysis backend. Make sure `python app.py` is running.", { kind: "network", path });
  }
  const text = await response.text().catch(() => "");
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = text; }
  if (!response.ok) {
    const msg = payload?.message || payload?.error || payload?.detail || `Backend error (${response.status})`;
    throw new ApiError(String(msg), { kind: "http", status: response.status, path });
  }
  return payload;
}

/* ──────────────────────── Small utilities ──────────────────────────────── */

const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") { const p = Number(v); return Number.isFinite(p) ? p : null; }
  return null;
};

// PostGIS WKT accepted by PostgREST
const toGeom = (lat, lng) => `SRID=4326;POINT(${lng} ${lat})`;

// Simple hash for image deduplication (not cryptographic)
async function hashFile(file) {
  // crypto.subtle only exists on secure origins (https / localhost).
  if (!globalThis.crypto?.subtle) return `nohash-${file.size}-${file.lastModified ?? 0}`;
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

// Quality score, category and severity are calculated ONLY by the Python backend
// (backend/scoring.py, RCI-v2). The frontend just displays and stores them, so
// there is a single source of truth.

// Reports saved before v2 used "Better" for the 50–74 band; show it as "Fair".
export function normalizeCategory(value) {
  if (value == null) return null;
  return String(value).trim().toLowerCase() === "better" ? "Fair" : value;
}

/* ─────────────────────── Normalizers ───────────────────────────────────── */

function normalizeReport(row) {
  if (!row) return null;
  const detections = Array.isArray(row.damage_detections) ? row.damage_detections : [];
  const primaryDamage = detections[0]?.damage_type ?? row.damage_type ?? null;
  return {
    id: String(row.id),
    imageUrl: row.image_url ?? null,
    annotatedImageUrl: row.annotated_image_url ?? null,
    damageType: primaryDamage,
    rawDamageType: primaryDamage,
    status: normalizeCategory(row.quality_category) ?? "Unknown",
    qualityScore: num(row.road_quality_score),
    qualityCategory: normalizeCategory(row.quality_category),
    // Free-text summary saved with the report (falls back to nothing for older rows).
    description: row.description ?? null,
    locationSource: row.location_source ?? null,
    isPublic: row.is_public ?? null,
    reporterName: row.profiles?.full_name ?? null,
    reporterEmail: null,
    location: {
      name: row.road_areas?.road_name ?? row.location ?? null,
      lat: num(row.latitude),
      lng: num(row.longitude),
    },
    // Model confidence only; the quality score has its own field above.
    confidence: num(row.confidence),
    detections: detections.map((d, i) => normalizeDetection(d, i)),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? row.created_at ?? null,
    authenticity: row.authenticity_status ?? null,
    raw: row,
  };
}

// A real box has a positive size; [0,0,0,0] is the "no box" placeholder some rows carry.
function toBox(box) {
  let x, y, w, h;
  if (Array.isArray(box) && box.length >= 4) [x, y, w, h] = box.map(Number);
  else if (box && typeof box === "object") [x, y, w, h] = [box.x, box.y, box.w, box.h].map(Number);
  else return null;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  return { x, y, w, h, unit: "fraction" };
}

export function normalizeDetection(value, index = 0) {
  const source = value && typeof value === "object" ? value : { damage_type: value };
  const rawLabel = source.damage_type ?? source.class_name ?? source.label ?? null;
  const box = source.bbox ?? source.box ?? null;
  return {
    id: source.id || `detection-${index}`,
    type: rawLabel,
    label: rawLabel,
    confidence: num(source.confidence ?? null),
    severity: source.severity ?? null,
    box: toBox(box),
    raw: source,
  };
}

/**
 * The backend returns boxes as normalised [x_centre, y_centre, w, h].
 * The rest of the app (DetectionImage, damage_detections.bbox) uses
 * normalised [x_left, y_top, w, h], so convert once, here.
 */
function centreBoxToTopLeft(box) {
  if (!Array.isArray(box) || box.length < 4) return null;
  const [xc, yc, w, h] = box.map(Number);
  if (![xc, yc, w, h].every(Number.isFinite)) return null;
  return [xc - w / 2, yc - h / 2, w, h];
}

export function normalizeAnalysis(payload) {
  const body = payload ?? {};
  const rawDetections = Array.isArray(body.detections) ? body.detections : [];
  const detections = rawDetections.map((d, i) => {
    const topLeft = centreBoxToTopLeft(d?.bbox);
    return normalizeDetection(topLeft ? { ...d, bbox: topLeft } : { ...d, bbox: null }, i);
  });
  // Only report what the service actually returned. Nothing is calculated here.
  const qualityScore = num(body.quality_score);
  return {
    id: body.id ?? null,
    status: body.status ?? null,
    annotatedImageUrl: body.annotated_image_url ?? body.result_image_url ?? null,
    detections,
    count: num(body.count) ?? rawDetections.length,
    summary: body.summary ?? null,
    qualityScore,
    qualityCategory: qualityScore === null ? null : normalizeCategory(body.quality_category),
    qualityColor: body.quality_color ?? null,
    severitySummary: body.severity_summary && typeof body.severity_summary === "object" ? body.severity_summary : null,
    damageTypeSummary:
      body.damage_type_summary && typeof body.damage_type_summary === "object" ? body.damage_type_summary : null,
    imageWidth: num(body.image_width),
    imageHeight: num(body.image_height),
    scoringVersion: body.scoring_version ?? null,
    scoreBreakdown: body.score_breakdown && typeof body.score_breakdown === "object" ? body.score_breakdown : null,
    raw: body,
  };
}

/* ────────────────────── Python backend: YOLO analysis ──────────────────── */

export async function analyzeRoadImage(file, options = {}) {
  if (!file) throw new ApiError("Choose a road image first.", { kind: "input" });
  const form = new FormData();
  form.append("image", file, file.name || "road-image.jpg");
  if (options.location) form.append("location", options.location);
  const payload = await backendRequest("/predict", { formData: form, signal: options.signal });
  return normalizeAnalysis(payload);
}

export async function analyzeRoadVideo(file, options = {}) {
  if (!file) throw new ApiError("Choose a road video first.", { kind: "input" });
  const form = new FormData();
  form.append("video", file, file.name || "road-video.mp4");
  const payload = await backendRequest("/predict", { formData: form, signal: options.signal });
  return normalizeAnalysis(payload);
}

export async function analyzeRoadFrame(file, options = {}) {
  if (!file) throw new ApiError("Choose a frame first.", { kind: "input" });
  const form = new FormData();
  form.append("frame", file, file.name || "road-frame.jpg");
  const payload = await backendRequest("/predict", { formData: form, signal: options.signal });
  return normalizeAnalysis(payload);
}

/* ──────────────────── Image upload to Supabase Storage ─────────────────── */

export async function uploadRoadImage(file) {
  const hash = await hashFile(file);
  const ext = file.name?.split(".").pop() || "jpg";
  const path = `reports/${Date.now()}-${hash}.${ext}`;
  const { error } = await supabase.storage.from("road-images").upload(path, file, { upsert: false });
  if (error) throw new ApiError(`Image upload failed: ${error.message}`, { kind: "storage" });
  const { data: { publicUrl } } = supabase.storage.from("road-images").getPublicUrl(path);
  return { url: publicUrl, hash, path };
}

/* ─────────────── Submit report: upload image + save to DB ──────────────── */

export async function submitRoadReport(formData = {}) {
  // Manual report from the public form (ReportForm.jsx). There is no model run
  // here, so the report has NO quality score: it is stored as "unrated" instead
  // of being given a fake score. The photo is optional.
  const { data: { user } } = await supabase.auth.getUser();

  let imageUrl = formData.image_url ?? null;
  let imageHash = formData.image_hash ?? null;
  const file = formData.imageFile ?? formData.image ?? null;   // ReportForm passes `image`
  if (file instanceof File) {
    const uploaded = await uploadRoadImage(file);
    imageUrl = uploaded.url;
    imageHash = uploaded.hash;
  }

  const lat = num(formData.latitude);
  const lng = num(formData.longitude);
  const hasCoords = lat !== null && lng !== null && !(lat === 0 && lng === 0);
  const text = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

  const reportRow = {
    user_id: user?.id ?? null,
    name: text(formData.name),
    email: text(formData.email),
    location: text(formData.location),
    damage_type: text(formData.damageType ?? formData.damage_type),
    description: text(formData.description),
    image_url: imageUrl,
    image_hash: imageHash,
    latitude: hasCoords ? lat : null,
    longitude: hasCoords ? lng : null,
    ...(hasCoords ? { location_geom: toGeom(lat, lng) } : {}),
    location_source: hasCoords ? formData.location_source ?? "manual_location" : "location_unavailable",
    authenticity_status: hasCoords ? "manual_unverified" : "no_location",
    road_quality_score: null,
    quality_category: null,
    processing_status: "completed",
    is_public: true,
  };

  const { data: report, error: reportError } = await supabase
    .from("road_reports")
    .insert(reportRow)
    .select()
    .single();
  if (reportError) throw new ApiError(reportError.message, { kind: "supabase" });
  return normalizeReport(report);
}

/* ─────────── Save a completed analysis (Upload page → Road History) ─────── */

const STORAGE_LIMIT_BYTES = 8 * 1024 * 1024 - 64 * 1024; // bucket limit is 8 MB (see supabase_setup.sql)
const STORAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic"];
const EXT_BY_TYPE = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic" };

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), type, quality));
}

/**
 * The upload page accepts images up to 12 MB but the storage bucket stops at 8 MB
 * and only takes a few formats. Re-encode in the browser only when needed.
 */
async function prepareImageForStorage(file) {
  if (file.size <= STORAGE_LIMIT_BYTES && STORAGE_TYPES.includes(file.type)) return file;

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ApiError(
      "This image is too large, or in a format report storage does not accept, and it could not be converted in your browser. Try a JPG or PNG under 8 MB.",
      { kind: "storage" }
    );
  }
  try {
    for (const maxSide of [2560, 2048, 1600, 1200]) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
      if (blob && blob.size <= STORAGE_LIMIT_BYTES) {
        const base = (file.name || "road-image").replace(/\.[^.]+$/, "");
        return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
      }
    }
  } finally {
    bitmap.close?.();
  }
  throw new ApiError("This image is still larger than 8 MB after compression. Try a smaller image.", { kind: "storage" });
}

const isDuplicateStorageError = (error) =>
  String(error?.statusCode) === "409" || /already exists|duplicate/i.test(error?.message || "");

/**
 * Persists a finished analysis using the existing tables:
 *   road_reports (one row)  +  damage_detections (one row per detection)  +  road-images bucket.
 *
 * Safe to call again after a failure or a double click: the report id is created once on the
 * Upload page and reused, the image path is derived from it, and an existing row is treated as
 * "already saved" instead of being inserted twice.
 *
 * Only real values are written. No location means NULL coordinates (never 0,0).
 */
export async function saveAnalysisReport({ reportId, file, analysis, location = null, placeName = "", isPublic = false }) {
  if (!reportId) throw new ApiError("Missing report id.", { kind: "input" });
  if (!(file instanceof Blob)) throw new ApiError("The analysed image is no longer available. Analyze it again to save.", { kind: "input" });
  if (!analysis) throw new ApiError("There is no analysis result to save.", { kind: "input" });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new ApiError("Sign in to save this report to Road History.", { kind: "auth" });

  /* 0. resolve / create road area for this location */
  const hasCoordsPre = Boolean(location) && num(location?.lat) !== null && num(location?.lng) !== null;
  let resolvedRoadAreaId = null;
  if (hasCoordsPre) {
    resolvedRoadAreaId = await resolveRoadArea(num(location.lat), num(location.lng), placeName?.trim() || null, null);
  }

  /* 1. image (deterministic path so a retry reuses the same object) */
  const uploadFile = await prepareImageForStorage(file);
  const ext = EXT_BY_TYPE[uploadFile.type] || "jpg";
  const path = `reports/${reportId}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("road-images")
    .upload(path, uploadFile, { upsert: false, contentType: uploadFile.type });
  if (uploadError && !isDuplicateStorageError(uploadError)) {
    throw new ApiError(`Image upload failed: ${uploadError.message}`, { kind: "storage" });
  }
  const { data: { publicUrl } } = supabase.storage.from("road-images").getPublicUrl(path);
  const imageHash = await hashFile(file);

  /* 2. report row */
  const detections = analysis.detections || [];
  const top = detections.reduce((best, d) => ((d.confidence ?? 0) > (best?.confidence ?? -1) ? d : best), null);
  const hasCoords = Boolean(location) && num(location.lat) !== null && num(location.lng) !== null;
  const lat = hasCoords ? num(location.lat) : null;
  const lng = hasCoords ? num(location.lng) : null;

  const reportRow = {
    ...(resolvedRoadAreaId ? { road_area_id: resolvedRoadAreaId } : {}),
    id: reportId,
    user_id: user.id,
    image_url: publicUrl,
    image_hash: imageHash,
    latitude: lat,
    longitude: lng,
    ...(hasCoords ? { location_geom: toGeom(lat, lng) } : {}),
    location_source: hasCoords ? location.source || "manual_location" : "location_unavailable",
    location_accuracy_meters: hasCoords ? num(location.accuracy) : null,
    authenticity_status: hasCoords
      ? { browser_gps: "verified_gps", exif_gps: "exif_unverified" }[location.source] || "manual_unverified"
      : "no_location",
    road_quality_score: analysis.qualityScore ?? null,
    ...(analysis.scoringVersion ? { scoring_version: analysis.scoringVersion } : {}),
    quality_category: analysis.qualityScore === null || analysis.qualityScore === undefined ? null : analysis.qualityCategory ?? null,
    processing_status: "completed",
    is_public: Boolean(isPublic),
    description: analysis.summary ?? null,
    location: placeName?.trim() || null,
    damage_type: top?.type ?? null,
    confidence: top?.confidence ?? null,
    detections: detections.map((d) => ({
      class_name: d.type,
      confidence: d.confidence,
      severity: d.raw?.severity ?? null,
      affected_area_ratio: num(d.raw?.affected_area_ratio),
      bbox: d.box ? [d.box.x, d.box.y, d.box.w, d.box.h] : null,
    })),
  };

  const { error: insertError } = await supabase.from("road_reports").insert(reportRow);
  const alreadySaved = insertError?.code === "23505"; // same id inserted by an earlier attempt
  if (insertError && !alreadySaved) {
    throw new ApiError(`Report could not be saved: ${insertError.message}`, { kind: "supabase" });
  }

  /* 3. detections — all rows in one statement; skipped if a previous attempt already wrote them */
  if (detections.length > 0) {
    let needDetections = true;
    if (alreadySaved) {
      const { count } = await supabase
        .from("damage_detections")
        .select("id", { count: "exact", head: true })
        .eq("report_id", reportId);
      needDetections = !count;
    }
    if (needDetections) {
      const rows = detections.map((d) => ({
        report_id: reportId,
        damage_type: d.type ?? "other_damage",
        confidence: d.confidence ?? 0,
        severity: d.raw?.severity ?? "unknown",   // set by backend/scoring.py
        affected_area_ratio: num(d.raw?.affected_area_ratio) ?? 0,
        bbox: d.box ? [d.box.x, d.box.y, d.box.w, d.box.h] : [0, 0, 0, 0],
      }));
      const { error: detError } = await supabase.from("damage_detections").insert(rows);
      if (detError) {
        // Do not leave a half-saved report behind; the retry starts clean with the same id.
        await supabase.from("road_reports").delete().eq("id", reportId);
        throw new ApiError(`Detections could not be saved: ${detError.message}`, { kind: "supabase" });
      }
    }
  }

  /* 4. read it back so "saved" means "it is really in the database" */
  const saved = await getRoadReport(reportId);
  return { report: saved, imageUrl: publicUrl };
}

/* ──────────────── Road Reports list (with detections join) ─────────────── */

// `status` is the workflow column (open / in_progress / resolved / closed);
// `qualityCategory` is the model's Good / Fair / Poor / Critical label.
function applyStatusFilters(query, filters = {}) {
  if (filters.qualityCategory) query = query.eq("quality_category", filters.qualityCategory);
  if (filters.status)          query = query.eq("processing_status", filters.status);
  if (filters.sort) {
    const asc = !filters.sort.startsWith("-");
    const col = filters.sort.replace(/^-/, "");
    query = query.order(col, { ascending: asc });
  }
  return query;
}

export async function getRoadReports(filters = {}) {
  // PostgREST does not support filtering on embedded foreign-table columns
  // via .or(). For search we resolve matching road_area_ids first, then
  // filter road_reports by those IDs.
  let areaIds = null;
  if (filters.search && filters.search.trim()) {
    const term = filters.search.trim();
    const { data: areas } = await supabase
      .from("road_areas")
      .select("id")
      .or(`road_name.ilike.%${term}%,city.ilike.%${term}%`);
    // If no areas match we still want to run the query (it will return 0 rows).
    areaIds = (areas ?? []).map((a) => a.id);
  }

  let query = supabase
    .from("road_reports")
    .select(`
      *,
      profiles ( full_name ),
      road_areas ( road_name, city ),
      damage_detections ( id, damage_type, confidence, severity, bbox )
    `, { count: "exact" })
    .order("created_at", { ascending: false });

  query = applyStatusFilters(query, filters);

  if (areaIds !== null) {
    if (areaIds.length === 0) {
      // No matching areas — return empty result immediately.
      return { items: [], total: 0, hasMore: false };
    }
    query = query.in("road_area_id", areaIds);
  }

  if (filters.damage_type) {
    // Filter via the damage_detections join — fetch matching report_ids first.
    const { data: dets } = await supabase
      .from("damage_detections")
      .select("report_id")
      .eq("damage_type", filters.damage_type);
    const reportIds = [...new Set((dets ?? []).map((d) => d.report_id))];
    if (reportIds.length === 0) return { items: [], total: 0, hasMore: false };
    query = query.in("id", reportIds);
  }

  if (filters.page && filters.limit) {
    const from = (filters.page - 1) * filters.limit;
    query = query.range(from, from + filters.limit - 1);
  } else {
    query = query.limit(50);
  }

  const { data, error, count } = await query;
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return { items: (data ?? []).map(normalizeReport), total: count ?? 0, hasMore: null };
}

export async function getRoadReport(id) {
  const { data, error } = await supabase
    .from("road_reports")
    .select(`
      *,
      profiles ( full_name ),
      road_areas ( road_name, city ),
      damage_detections ( id, damage_type, confidence, severity, bbox )
    `)
    .eq("id", id)
    .single();
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return normalizeReport(data);
}

/* ──────────────────── History ──────────────────────────────────────────── */

export async function getRoadHistory(filters = {}) {
  let query = supabase
    .from("road_reports")
    .select(`
      *,
      profiles ( full_name ),
      road_areas ( road_name, city ),
      damage_detections ( id, damage_type, confidence, severity, bbox )
    `)
    .order("created_at", { ascending: false })
    .limit(100);

  query = applyStatusFilters(query, filters);
  if (filters.road_area_id) query = query.eq("road_area_id", filters.road_area_id);

  const { data, error } = await query;
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  let items = (data ?? []).map(normalizeReport);
  if (filters.damage_type) {
    items = items.filter((report) =>
      report.detections.some((d) => normalizeDamageKey(d.type) === filters.damage_type)
    );
  }
  return items;
}

/* ──────────────────── Map locations ────────────────────────────────────── */

export async function getRoadLocations() {
  const { data, error } = await supabase
    .from("road_reports")
    .select(`
      id, latitude, longitude, road_quality_score, quality_category, created_at, location,
      road_areas ( road_name ),
      damage_detections ( damage_type )
    `)
    .not("latitude", "is", null)
    .not("longitude", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return (data ?? []).map((row) => ({
    id: String(row.id),
    name: row.road_areas?.road_name ?? row.location ?? `${row.latitude?.toFixed(4)}, ${row.longitude?.toFixed(4)}`,
    lat: num(row.latitude),
    lng: num(row.longitude),
    damageType: row.damage_detections?.[0]?.damage_type ?? null,
    latestStatus: row.quality_category ?? null,
    qualityScore: num(row.road_quality_score),
    lastReportedAt: row.created_at ?? null,
    raw: row,
  }));
}

/* ──────────────────── Analytics ────────────────────────────────────────── */

export async function getRoadAnalytics() {
  const [{ data: reports, error: e1 }, { data: detections, error: e2 }] = await Promise.all([
    supabase.from("road_reports").select("quality_category, road_quality_score, created_at"),
    supabase.from("damage_detections").select("damage_type"),
  ]);
  if (e1) throw new ApiError(e1.message, { kind: "supabase" });

  const rows = reports ?? [];
  const dets = detections ?? [];

  const byType = {};
  dets.forEach((d) => {
    const key = d.damage_type ?? "other_damage";
    byType[key] = (byType[key] ?? 0) + 1;
  });

  return {
    totalReports: rows.length,
    potholes: byType["pothole"] ?? 0,
    cracks: (byType["longitudinal_crack"] ?? 0) + (byType["transverse_crack"] ?? 0) + (byType["alligator_crack"] ?? 0),
    locations: rows.length,
    resolved: rows.filter((r) => r.quality_category === "Good").length,
    open: rows.filter((r) => r.quality_category === "Critical" || r.quality_category === "Poor").length,
    avgQualityScore: rows.length
      ? Math.round(rows.reduce((s, r) => s + (num(r.road_quality_score) ?? 0), 0) / rows.length)
      : null,
    byDamageType: Object.entries(byType).map(([label, count]) => ({ type: label, label, count, key: label })),
    byQuality: ["Good", "Fair", "Poor", "Critical"].map((cat) => ({
      label: cat,
      count: rows.filter((r) => normalizeCategory(r.quality_category) === cat).length,
    })),
    series: [],
    highlights: [],
    raw: rows,
  };
}

/* ──────────────────── Deterioration (quality_history) ──────────────────── */

export async function getDeteriorationData(period = "monthly") {
  const { data, error } = await supabase
    .from("road_reports")
    .select("road_quality_score, quality_category, created_at, damage_detections ( damage_type )")
    .order("created_at", { ascending: true });
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  const rows = data ?? [];

  const buckets = {};
  const damageCounts = {};
  const categoryCounts = {};
  const titleCase = (v) =>
    String(v).replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  rows.forEach((r) => {
    const d = new Date(r.created_at);
    let key;
    if (period === "daily") key = d.toISOString().slice(0, 10);
    else if (period === "weekly") { const wk = Math.ceil(d.getDate() / 7); key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")} W${wk}`; }
    else if (period === "yearly") key = String(d.getFullYear());
    else key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!buckets[key]) buckets[key] = { scores: [], count: 0 };
    const score = num(r.road_quality_score);
    if (score !== null && score !== undefined) buckets[key].scores.push(score);
    buckets[key].count++;

    if (r.quality_category) {
      const c = titleCase(normalizeCategory(r.quality_category));
      categoryCounts[c] = (categoryCounts[c] || 0) + 1;
    }
    (r.damage_detections || []).forEach((det) => {
      const k = normalizeDamageKey(det.damage_type) || slugOther(det.damage_type);
      const label = DAMAGE_LABELS[k] || titleCase(k);
      damageCounts[label] = (damageCounts[label] || 0) + 1;
    });
  });

  const series = Object.entries(buckets).map(([label, { scores, count }]) => ({
    label,
    value: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
    count,
    key: label,
  }));
  const toList = (o) =>
    Object.entries(o).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

  return {
    series,
    byDamageType: toList(damageCounts),
    byCategory: toList(categoryCounts),
    current: null,
    previous: null,
    average: null,
    raw: rows,
  };
}

const DAMAGE_LABELS = {
  pothole: "Pothole",
  longitudinal_crack: "Longitudinal Crack",
  transverse_crack: "Transverse Crack",
  alligator_crack: "Alligator Crack",
  other_corruption: "Other Corruption",
};
const slugOther = (v) => String(v ?? "other_corruption").toLowerCase().replace(/[^a-z0-9]+/g, "_");

/* ──────────────────── History Analytics ───────────────────────────────── */

/**
 * getHistoryAnalytics — aggregate data for the Road History dashboard charts.
 *
 * Returns:
 *   timeSeries    — [{ label, count }]   bucketed by period
 *   byDamageType  — [{ label, count }]   counts per canonical damage type
 *   totalReports  — number
 *
 * Filters applied (same as getRoadHistory):
 *   period        — "daily" | "weekly" | "monthly" | "yearly"
 *   damage_type   — canonical damage key (optional)
 *   status        — workflow status (optional)
 */
export async function getHistoryAnalytics(filters = {}) {
  const period = filters.period || "monthly";

  let query = supabase
    .from("road_reports")
    .select(`
      id,
      created_at,
      processing_status,
      damage_detections ( damage_type )
    `)
    .order("created_at", { ascending: true })
    .limit(1000);

  if (filters.status) query = query.eq("processing_status", filters.status);
  if (filters.road_area_id) query = query.eq("road_area_id", filters.road_area_id);

  // If damage_type filter: pre-resolve matching report IDs via damage_detections
  if (filters.damage_type) {
    const { data: dets } = await supabase
      .from("damage_detections")
      .select("report_id")
      .eq("damage_type", filters.damage_type);
    const ids = [...new Set((dets ?? []).map((d) => d.report_id))];
    if (ids.length === 0) {
      return { timeSeries: [], byDamageType: _allDamageTypesZero(), totalReports: 0 };
    }
    query = query.in("id", ids);
  }

  const { data, error } = await query;
  if (error) throw new ApiError(error.message, { kind: "supabase" });

  const rows = data ?? [];

  /* ── bucket by time period ── */
  const timeBuckets = {};
  rows.forEach((r) => {
    const d = new Date(r.created_at);
    let key;
    if (period === "daily") {
      key = d.toISOString().slice(0, 10);
    } else if (period === "weekly") {
      // ISO week: year + "W" + week number
      const jan1 = new Date(d.getFullYear(), 0, 1);
      const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
      key = `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
    } else if (period === "yearly") {
      key = String(d.getFullYear());
    } else {
      // monthly (default)
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    timeBuckets[key] = (timeBuckets[key] || 0) + 1;
  });

  const timeSeries = Object.entries(timeBuckets)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([label, count]) => ({ label, count }));

  /* ── damage type counts from detections ── */
  const dtCounts = {};
  rows.forEach((r) => {
    (r.damage_detections || []).forEach((det) => {
      const key = normalizeDamageKey(det.damage_type) || "other_corruption";
      dtCounts[key] = (dtCounts[key] || 0) + 1;
    });
  });

  // Ensure all 5 canonical types are represented (even as 0) so chart is stable
  const CANONICAL = [
    { key: "pothole",            label: "Pothole" },
    { key: "longitudinal_crack", label: "Longitudinal Crack" },
    { key: "transverse_crack",   label: "Transverse Crack" },
    { key: "alligator_crack",    label: "Alligator Crack" },
    { key: "other_corruption",   label: "Other Corruption" },
  ];
  const byDamageType = CANONICAL.map(({ key, label }) => ({
    label,
    count: dtCounts[key] || 0,
    key,
  })).filter((d) => d.count > 0); // only show types with data

  return {
    timeSeries,
    byDamageType: byDamageType.length ? byDamageType : CANONICAL.map(({ label, key }) => ({ label, count: 0, key })),
    totalReports: rows.length,
  };
}

function _allDamageTypesZero() {
  return [
    { label: "Pothole",            count: 0, key: "pothole" },
    { label: "Longitudinal Crack", count: 0, key: "longitudinal_crack" },
    { label: "Transverse Crack",   count: 0, key: "transverse_crack" },
    { label: "Alligator Crack",    count: 0, key: "alligator_crack" },
    { label: "Other Corruption",   count: 0, key: "other_corruption" },
  ];
}

/* ──────────────────── Detections list ─────────────────────────────────── */

export async function getDetections(filters = {}) {
  let query = supabase
    .from("damage_detections")
    .select(`
      id, damage_type, confidence, severity, bbox, created_at,
      road_reports ( id, latitude, longitude, road_areas ( road_name ) )
    `)
    .order("created_at", { ascending: false })
    .limit(100);

  if (filters.damage_type) query = query.eq("damage_type", filters.damage_type);
  if (filters.severity) query = query.eq("severity", filters.severity);

  const { data, error } = await query;
  if (error) throw new ApiError(error.message, { kind: "supabase" });

  return (data ?? []).map((d) => ({
    ...normalizeDetection(d),
    reportId: d.road_reports?.id ? String(d.road_reports.id) : null,
    location: d.road_reports ? {
      name: d.road_reports.road_areas?.road_name ?? null,
      lat: num(d.road_reports.latitude),
      lng: num(d.road_reports.longitude),
    } : null,
    createdAt: d.created_at ?? null,
  }));
}

/* ──────────────────── Highlights (recent critical reports) ─────────────── */

export async function getHighlights() {
  const { data, error } = await supabase
    .from("road_reports")
    .select(`
      *,
      road_areas ( road_name ),
      damage_detections ( damage_type, confidence, severity )
    `)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return (data ?? []).map(normalizeReport);
}

/* ──────────────────── Notifications ───────────────────────────────────── */

export async function getNotifications() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    console.warn("notifications table error:", error.message);
    return [];
  }
  return (data ?? []).map((row) => ({
    id: String(row.id),
    title: row.title ?? "Update",
    message: row.message ?? null,
    type: row.type ?? null,
    link: row.link ?? null,
    read: row.is_read ?? false,
    createdAt: row.created_at ?? null,
    raw: row,
  }));
}

/* ──────────────────── Profile (auth + profiles table) ──────────────────── */

export async function getUserProfile() {
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) throw new ApiError("Not signed in.", { kind: "auth" });

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();

  return {
    name: profile?.full_name ?? user.user_metadata?.full_name ?? null,
    email: user.email ?? null,
    avatarUrl: profile?.avatar_url ?? user.user_metadata?.avatar_url ?? null,
    phone: user.phone ?? null,
    role: user.user_metadata?.role ?? null,
    reputationScore: profile?.reputation_score ?? null,
    joinedAt: user.created_at ?? null,
    reports: null,
    detections: null,
    resolved: null,
    raw: { user, profile },
  };
}

export async function updateUserProfile(updates = {}) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new ApiError("Not signed in.", { kind: "auth" });

  // Update profiles table
  const { error: profileErr } = await supabase
    .from("profiles")
    .upsert({ id: user.id, ...updates, updated_at: new Date().toISOString() });
  if (profileErr) throw new ApiError(profileErr.message, { kind: "supabase" });

  // Also update auth metadata if name provided
  if (updates.full_name) {
    await supabase.auth.updateUser({ data: { full_name: updates.full_name } });
  }
  return getUserProfile();
}

/* ──────────────────── Users (from profiles table) ──────────────────────── */

export async function getUsers() {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url, reputation_score, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return (data ?? []).map((r) => ({
    id: String(r.id),
    name: r.full_name ?? null,
    email: null,
    role: null,
    status: null,
    avatarUrl: r.avatar_url ?? null,
    reputationScore: r.reputation_score ?? null,
    createdAt: r.created_at ?? null,
    raw: r,
  }));
}

/* ──────────────────── Road Areas ───────────────────────────────────────── */

export async function getRoadAreas() {
  const { data, error } = await supabase
    .from("road_areas")
    .select("*")
    .order("latest_observed_date", { ascending: false })
    .limit(100);
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return data ?? [];
}

/* ──────────────────── Per-road tracking helpers ────────────────────────── */

/**
 * Calls the find_or_create_road_area DB function via RPC.
 * Returns the road_area UUID string, or null on any error / invalid coords.
 * Never throws — failures are silent so report saving always succeeds.
 */
export async function resolveRoadArea(lat, lng, roadName = null, city = null) {
  if (lat == null || lng == null) return null;
  try {
    const { data, error } = await supabase.rpc("find_or_create_road_area", {
      p_lat: lat,
      p_lng: lng,
      p_road_name: roadName || "Unknown Road",
      p_city: city || "Unknown City",
    });
    if (error) {
      console.warn("[resolveRoadArea] RPC error:", error.message);
      return null;
    }
    return data ?? null;
  } catch (err) {
    console.warn("[resolveRoadArea] unexpected error:", err);
    return null;
  }
}

/**
 * Returns road areas that have at least one linked report, ordered by most
 * recently observed first. Used to populate road selector dropdowns.
 */
export async function getRoadsWithReports() {
  const { data, error } = await supabase
    .from("road_areas")
    .select("id, road_name, city, report_count, current_quality_score, latest_observed_date, trend_status")
    .gt("report_count", 0)
    .order("latest_observed_date", { ascending: false })
    .limit(200);
  if (error) throw new ApiError(error.message, { kind: "supabase" });
  return (data ?? []).map((r) => ({
    id: r.id,
    name: r.road_name ?? "Unknown Road",
    city: r.city ?? null,
    label: [r.road_name, r.city].filter(Boolean).join(", ") || "Unknown Road",
    reportCount: r.report_count ?? 0,
    qualityScore: r.current_quality_score ?? null,
    lastSeen: r.latest_observed_date ?? null,
    trend: r.trend_status ?? null,
  }));
}

/**
 * Returns full history for a single road area: reports list, time-series
 * buckets, damage-type breakdown, and the road area metadata.
 *
 * @param {string} roadAreaId  UUID of the road_area row
 * @param {string} [period]    "daily" | "weekly" | "monthly" | "yearly"
 */
export async function getPerRoadHistory(roadAreaId, period = "monthly") {
  if (!roadAreaId) throw new ApiError("road_area_id is required", { kind: "input" });

  const [{ data: areaData, error: areaErr }, { data: reportsData, error: repErr }] = await Promise.all([
    supabase.from("road_areas").select("*").eq("id", roadAreaId).single(),
    supabase
      .from("road_reports")
      .select(`
        *,
        profiles ( full_name ),
        road_areas ( road_name, city ),
        damage_detections ( id, damage_type, confidence, severity, bbox )
      `)
      .eq("road_area_id", roadAreaId)
      .order("created_at", { ascending: true })
      .limit(500),
  ]);

  if (areaErr) throw new ApiError(areaErr.message, { kind: "supabase" });
  if (repErr) throw new ApiError(repErr.message, { kind: "supabase" });

  const rows = reportsData ?? [];

  /* time-series buckets */
  const timeBuckets = {};
  rows.forEach((r) => {
    const d = new Date(r.created_at);
    let key;
    if (period === "daily") {
      key = d.toISOString().slice(0, 10);
    } else if (period === "weekly") {
      const jan1 = new Date(d.getFullYear(), 0, 1);
      const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
      key = `${d.getFullYear()}-W${String(week).padStart(2, "0")}`;
    } else if (period === "yearly") {
      key = String(d.getFullYear());
    } else {
      key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    }
    timeBuckets[key] = (timeBuckets[key] || 0) + 1;
  });
  const timeSeries = Object.entries(timeBuckets)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([label, count]) => ({ label, count }));

  /* quality-score timeline (only rows with real scores) */
  const qualityTimeline = rows
    .filter((r) => r.road_quality_score != null && r.road_quality_score > 0)
    .map((r) => ({ date: r.created_at, score: r.road_quality_score, label: r.created_at?.slice(0, 10) }));

  /* damage-type breakdown */
  const dtCounts = {};
  rows.forEach((r) => {
    (r.damage_detections || []).forEach((det) => {
      const key = normalizeDamageKey(det.damage_type) || "other_corruption";
      dtCounts[key] = (dtCounts[key] || 0) + 1;
    });
  });
  const CANONICAL = [
    { key: "pothole", label: "Pothole" },
    { key: "longitudinal_crack", label: "Longitudinal Crack" },
    { key: "transverse_crack", label: "Transverse Crack" },
    { key: "alligator_crack", label: "Alligator Crack" },
    { key: "other_corruption", label: "Other" },
  ];
  const byDamageType = CANONICAL
    .map(({ key, label }) => ({ key, label, count: dtCounts[key] || 0 }))
    .filter(({ count }) => count > 0);

  return {
    roadArea: areaData,
    reportsList: rows.map(normalizeReport),
    timeSeries,
    qualityTimeline,
    byDamageType,
    totalReports: rows.length,
  };
}

/* ──────────────────── Named export (default) ───────────────────────────── */

export const api = {
  analyzeRoadImage,
  analyzeRoadVideo,
  analyzeRoadFrame,
  uploadRoadImage,
  getRoadReports,
  getRoadReport,
  submitRoadReport,
  saveAnalysisReport,
  getRoadHistory,
  getRoadLocations,
  getDetections,
  getRoadAnalytics,
  getDeteriorationData,
  getHistoryAnalytics,
  getHighlights,
  getNotifications,
  getUserProfile,
  updateUserProfile,
  getUsers,
  getRoadAreas,
  resolveRoadArea,
  getRoadsWithReports,
  getPerRoadHistory,
};

export default api;
