/**
 * RoadWatch report export.
 *
 * A "report model" is a plain object holding only data that really exists.
 * Anything missing is listed in `unavailable` so the PDF/JSON can say so
 * instead of inventing values.
 *
 * jsPDF is already a dependency of the project; it is loaded lazily so it
 * never adds weight to the first page load.
 */
import { damageLabel, formatDateTime, normalizeDamageKey } from "@/lib/roadwatch";
import { locationSourceLabel } from "@/lib/geo";

const MODEL_VERSION = 1;

/* ───────────────────────── Small helpers ───────────────────────────────── */

export function shortReportId(id) {
  if (!id) return null;
  return `RW-${String(id).replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

const isNum = (value) => typeof value === "number" && Number.isFinite(value);

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function percent(value) {
  if (!isNum(value)) return null;
  return Math.round((value <= 1 ? value * 100 : value) * 10) / 10;
}

/** Collapse detections into [{ key, label, count }] in first-seen order. */
function summarizeTypes(detections) {
  const order = [];
  const counts = new Map();
  detections.forEach((detection) => {
    const key = normalizeDamageKey(detection.type) || String(detection.type || "unknown");
    if (!counts.has(key)) {
      counts.set(key, { key, label: damageLabel(detection.type, detection.label), count: 0 });
      order.push(key);
    }
    counts.get(key).count += 1;
  });
  return order.map((key) => counts.get(key));
}

function severityCounts(detections) {
  const known = detections.filter((detection) => detection.severity);
  if (!known.length) return null;
  const counts = { high: 0, medium: 0, low: 0 };
  known.forEach((detection) => {
    if (counts[detection.severity] !== undefined) counts[detection.severity] += 1;
  });
  return counts;
}

function buildUnavailable(model) {
  const missing = [];
  if (!model.location) missing.push("Location: no coordinates were attached to this report.");
  if (!model.quality) missing.push("Road quality score: the analysis service did not return one.");
  if (!model.recommendations.length) missing.push("Recommendations: the analysis service did not return any.");
  if (model.detections.length && model.detections.some((d) => d.confidence === null)) {
    missing.push("Confidence: not returned for some detections.");
  }
  if (!model.summary) missing.push("Summary: the analysis service did not return a text summary.");
  return missing;
}

function normalizeBox(box) {
  if (!box || ![box.x, box.y, box.w, box.h].every(isNum)) return null;
  return { x: box.x, y: box.y, w: box.w, h: box.h };
}

function modelDetection(detection) {
  const severity = detection?.raw?.severity ?? null;
  return {
    type: detection?.type ?? null,
    label: damageLabel(detection?.type, detection?.label),
    confidence: isNum(detection?.confidence) ? detection.confidence : null,
    severity: typeof severity === "string" ? severity : null,
    // Normalised 0-1 box, top-left origin: { x, y, w, h }. Only if the service returned one.
    box: normalizeBox(detection?.box),
  };
}

function finishModel(model) {
  model.damageTypes = summarizeTypes(model.detections);
  model.severity = severityCounts(model.detections);
  model.unavailable = buildUnavailable(model);
  return model;
}

/* ───────────────────────── Model builders ──────────────────────────────── */

/**
 * Live (just analysed) report.
 * `analysis` is the object returned by analyzeRoadImage().
 * `location` is the confirmed location or null.
 */
export function reportModelFromAnalysis({ reportId, analyzedAt, analysis, location, placeName, imageName, saved }) {
  const detections = (analysis?.detections || []).map(modelDetection);
  const recommendations = Array.isArray(analysis?.raw?.recommendations)
    ? analysis.raw.recommendations.filter((item) => typeof item === "string" && item.trim())
    : [];

  return finishModel({
    modelVersion: MODEL_VERSION,
    reportId: reportId || null,
    displayId: shortReportId(reportId),
    analyzedAt: toIso(analyzedAt),
    generatedAt: new Date().toISOString(),
    status: saved ? "Saved to Road History" : "Analysis completed (not saved)",
    imageName: imageName || null,
    imageUrl: null,
    summary: analysis?.summary || null,
    quality: isNum(analysis?.qualityScore)
      ? { score: analysis.qualityScore, category: analysis.qualityCategory || null }
      : null,
    reportedCount: isNum(analysis?.count) ? analysis.count : detections.length,
    detections,
    location: location && isNum(location.lat) && isNum(location.lng)
      ? {
          lat: location.lat,
          lng: location.lng,
          source: location.source || null,
          sourceLabel: locationSourceLabel(location.source),
          accuracyMeters: isNum(location.accuracy) ? location.accuracy : null,
        }
      : null,
    placeName: placeName || null,
    recommendations,
  });
}

/** Saved report: `report` is a normalised record from services/api.js. */
export function reportModelFromSaved(report) {
  const raw = report?.raw || {};
  const detections = (report?.detections || []).map(modelDetection);
  const hasCoords = isNum(report?.location?.lat) && isNum(report?.location?.lng);

  return finishModel({
    modelVersion: MODEL_VERSION,
    reportId: report?.id || null,
    displayId: shortReportId(report?.id),
    analyzedAt: toIso(raw.created_at || report?.createdAt),
    generatedAt: new Date().toISOString(),
    status: "Saved to Road History",
    imageName: null,
    imageUrl: report?.imageUrl || null,
    summary: report?.description || null,
    quality: isNum(report?.qualityScore)
      ? { score: report.qualityScore, category: report.qualityCategory || null }
      : null,
    reportedCount: detections.length,
    detections,
    location: hasCoords
      ? {
          lat: report.location.lat,
          lng: report.location.lng,
          source: raw.location_source || null,
          sourceLabel: locationSourceLabel(raw.location_source),
          accuracyMeters: isNum(raw.location_accuracy_meters) ? raw.location_accuracy_meters : null,
        }
      : null,
    placeName: raw.location || report?.location?.name || null,
    recommendations: [],
  });
}

/* ───────────────────────── File download plumbing ──────────────────────── */

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function fileStem(model) {
  return `roadwatch-report-${(model.displayId || "report").toLowerCase()}`;
}

/* ───────────────────────── JSON ────────────────────────────────────────── */

export function downloadReportJson(model) {
  const payload = {
    generator: "RoadWatch",
    ...model,
    // Never embed image bytes in the JSON; keep the reference only.
    imageUrl: model.imageUrl || null,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  triggerDownload(blob, `${fileStem(model)}.json`);
}

/* ───────────────────────── Image for the PDF ───────────────────────────── */

async function loadImage(source) {
  let objectUrl = null;
  let src = source;
  if (typeof source === "string") {
    const response = await fetch(source, { mode: "cors" });
    if (!response.ok) throw new Error("Image request failed");
    objectUrl = URL.createObjectURL(await response.blob());
    src = objectUrl;
  } else {
    objectUrl = URL.createObjectURL(source);
    src = objectUrl;
  }
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Image could not be decoded"));
      image.src = src;
    });
    return image;
  } finally {
    // The decoded bitmap stays valid after the URL is revoked.
    if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
}

/** Returns { dataUrl, width, height } with the model's real boxes drawn on top. */
async function renderImageForPdf(source, detections) {
  const image = await loadImage(source);
  const maxSide = 1400;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0, width, height);

  context.lineWidth = Math.max(2, Math.round(width / 300));
  context.strokeStyle = "#e11d48";
  context.fillStyle = "#e11d48";
  context.font = `${Math.max(12, Math.round(width / 55))}px sans-serif`;
  detections.forEach((detection, index) => {
    const box = detection.box;
    if (!box) return;
    const x = Math.max(0, Math.min(1, box.x)) * width;
    const y = Math.max(0, Math.min(1, box.y)) * height;
    const w = Math.max(0, Math.min(1 - box.x, box.w)) * width;
    const h = Math.max(0, Math.min(1 - box.y, box.h)) * height;
    context.strokeRect(x, y, w, h);
    const tag = `${index + 1}`;
    const tagSize = Math.max(16, Math.round(width / 45));
    context.fillRect(x, Math.max(0, y - tagSize), tagSize, tagSize);
    context.fillStyle = "#ffffff";
    context.fillText(tag, x + tagSize * 0.28, Math.max(tagSize * 0.8, y - tagSize * 0.2));
    context.fillStyle = "#e11d48";
  });

  return { dataUrl: canvas.toDataURL("image/jpeg", 0.85), width, height };
}

/* ───────────────────────── PDF ─────────────────────────────────────────── */

// jsPDF's built-in fonts only cover Latin-1. Keep text readable instead of garbled.
function pdfText(value) {
  return String(value ?? "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, "x")
    .replace(/[\u2022\u00B7]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g, "?");
}

const GREEN = [38, 74, 56];
const INK = [30, 41, 36];
const MUTED = [100, 116, 108];
const PALE = [232, 240, 246];

/**
 * @param {object} model          from reportModelFrom*()
 * @param {File|Blob|string|null} imageSource  local file, or a URL for saved reports
 * @returns {Promise<{ imageEmbedded: boolean }>}
 */
export async function downloadReportPdf(model, imageSource = null) {
  const { jsPDF } = await import("jspdf");

  const notes = [...model.unavailable];
  let rendered = null;
  if (imageSource) {
    try {
      rendered = await renderImageForPdf(imageSource, model.detections);
    } catch {
      notes.push("Image: the road image could not be embedded in this PDF.");
    }
  } else {
    notes.push("Image: not available for this report.");
  }

  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 0;

  const setColor = (rgb) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);

  const drawHeader = () => {
    doc.setFillColor(GREEN[0], GREEN[1], GREEN[2]);
    doc.rect(0, 0, pageWidth, 78, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(255, 255, 255);
    doc.text("RoadWatch", margin, 38);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.text("Road Analysis Report", margin, 58);
    doc.setFontSize(10);
    doc.text(pdfText(model.displayId || "Report"), pageWidth - margin, 38, { align: "right" });
    doc.text(pdfText(formatDateTime(model.analyzedAt) || "Date not available"), pageWidth - margin, 58, {
      align: "right",
    });
    y = 108;
  };

  const ensure = (height) => {
    if (y + height > pageHeight - 56) {
      doc.addPage();
      y = margin;
    }
  };

  const heading = (text) => {
    ensure(40);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    setColor(GREEN);
    doc.text(pdfText(text), margin, y);
    doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
    doc.setLineWidth(0.8);
    doc.line(margin, y + 5, margin + contentWidth, y + 5);
    y += 24;
  };

  const paragraph = (text, { size = 10.5, color = INK, bold = false, indent = 0 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    setColor(color);
    const lines = doc.splitTextToSize(pdfText(text), contentWidth - indent);
    lines.forEach((line) => {
      ensure(size + 5);
      doc.text(line, margin + indent, y);
      y += size + 4;
    });
    y += 2;
  };

  const keyValue = (label, value) => {
    if (value === null || value === undefined || value === "") return;
    ensure(16);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    setColor(MUTED);
    doc.text(pdfText(label), margin, y);
    doc.setFont("helvetica", "normal");
    setColor(INK);
    const lines = doc.splitTextToSize(pdfText(value), contentWidth - 130);
    lines.forEach((line, index) => {
      if (index > 0) ensure(14);
      doc.text(line, margin + 130, y);
      if (index < lines.length - 1) y += 14;
    });
    y += 16;
  };

  drawHeader();

  /* Overview */
  heading("Report overview");
  keyValue("Report ID", model.reportId);
  keyValue("Reference", model.displayId);
  keyValue("Analysed", formatDateTime(model.analyzedAt));
  keyValue("Status", model.status);
  keyValue("Image file", model.imageName);
  keyValue("Report created", formatDateTime(model.generatedAt));
  y += 6;

  /* Summary */
  heading("Analysis summary");
  if (model.summary) paragraph(model.summary);
  else paragraph("The analysis service did not return a text summary.", { color: MUTED });
  if (model.quality) {
    keyValue(
      "Road quality",
      `${model.quality.score}/100${model.quality.category ? ` - ${model.quality.category}` : ""}`
    );
  }
  keyValue("Detections", String(model.reportedCount));
  if (model.severity) {
    keyValue(
      "Severity split",
      `High ${model.severity.high}, Medium ${model.severity.medium}, Low ${model.severity.low}`
    );
  }
  y += 6;

  /* Image */
  if (rendered) {
    heading("Analysed image");
    const maxHeight = 300;
    const ratio = rendered.width / rendered.height;
    let drawWidth = contentWidth;
    let drawHeight = drawWidth / ratio;
    if (drawHeight > maxHeight) {
      drawHeight = maxHeight;
      drawWidth = drawHeight * ratio;
    }
    ensure(drawHeight + 20);
    doc.addImage(rendered.dataUrl, "JPEG", margin, y, drawWidth, drawHeight);
    y += drawHeight + 8;
    if (model.detections.some((detection) => detection.box)) {
      paragraph("Numbers on the image match the detection list below.", { size: 9, color: MUTED });
    }
    y += 4;
  }

  /* Detections */
  heading("Detected road damage");
  if (!model.detections.length) {
    paragraph("No road damage was detected in this image by the analysis service.");
  } else {
    if (model.damageTypes.length) {
      paragraph(model.damageTypes.map((type) => `${type.label}: ${type.count}`).join("   |   "), { bold: true });
    }
    // table header
    ensure(26);
    doc.setFillColor(PALE[0], PALE[1], PALE[2]);
    doc.rect(margin, y - 12, contentWidth, 20, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    setColor(GREEN);
    doc.text("#", margin + 8, y + 2);
    doc.text("Damage type", margin + 34, y + 2);
    doc.text("Confidence", margin + 250, y + 2);
    doc.text("Severity", margin + 340, y + 2);
    doc.text("Position in image", margin + 410, y + 2);
    y += 22;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    setColor(INK);
    model.detections.forEach((detection, index) => {
      ensure(18);
      const confidence = percent(detection.confidence);
      const box = detection.box;
      const position = box
        ? `${Math.round(box.x * 100)}%, ${Math.round(box.y * 100)}% (${Math.round(box.w * 100)}x${Math.round(box.h * 100)}%)`
        : "Not available";
      doc.text(String(index + 1), margin + 8, y);
      doc.text(pdfText(detection.label), margin + 34, y);
      doc.text(confidence === null ? "Not available" : `${confidence}%`, margin + 250, y);
      doc.text(pdfText(detection.severity ? detection.severity : "Not available"), margin + 340, y);
      doc.text(pdfText(position), margin + 410, y);
      y += 16;
    });
  }
  y += 8;

  /* Location */
  heading("Location");
  if (model.location) {
    keyValue("Coordinates", `${model.location.lat.toFixed(6)}, ${model.location.lng.toFixed(6)}`);
    keyValue("Source", model.location.sourceLabel || "Not recorded");
    if (isNum(model.location.accuracyMeters)) {
      keyValue("Accuracy", `about ${Math.round(model.location.accuracyMeters)} m`);
    }
  } else {
    paragraph("No location was attached to this report.", { color: MUTED });
  }
  keyValue("Place name", model.placeName);
  y += 6;

  /* Recommendations */
  heading("Recommendations");
  if (model.recommendations.length) {
    model.recommendations.forEach((item) => paragraph(`- ${item}`));
  } else {
    paragraph("The analysis service did not return any recommendations for this report.", { color: MUTED });
  }
  y += 6;

  /* Unavailable information */
  heading("Information not available");
  if (notes.length) {
    notes.forEach((item) => paragraph(`- ${item}`, { size: 10 }));
  } else {
    paragraph("Everything RoadWatch collects for a report is included above.", { color: MUTED });
  }

  /* Footer on every page */
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(200, 210, 205);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    setColor(MUTED);
    doc.text(
      pdfText(`RoadWatch - results are produced by the connected analysis model and are not an engineering assessment.`),
      margin,
      pageHeight - 26
    );
    doc.text(`Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 26, { align: "right" });
  }

  doc.save(`${fileStem(model)}.pdf`);
  return { imageEmbedded: Boolean(rendered) };
}
