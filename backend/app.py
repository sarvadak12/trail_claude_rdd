"""
RoadWatch inference backend — FastAPI + YOLO (best.pt)

Run:
    pip install -r requirements.txt
    python app.py

Optional environment variables:
    ROADWATCH_MODEL      detection weights     (default best.pt)
    ROADWATCH_SEG_MODEL  segmentation weights  (default rfdetr_seg.pth if present and the rfdetr
                         package is installed, otherwise seg.pt; a .pth file means RF-DETR)
    ROADWATCH_SEG_EXTRA_CONF  min confidence for outlines that match no detection (default 0.5)
    ROADWATCH_CONF   confidence cut-off  (default 0.25)
    ROADWATCH_IOU    NMS IoU threshold   (default 0.5)
    ROADWATCH_SEG_CONF  confidence cut-off for the segmentation model (default 0.15;
                        its outlines are only kept where they overlap a detection)
    ROADWATCH_IMGSZ  inference size in pixels (default 640; try 960 or 1280 for close-ups)
    ROADWATCH_AUGMENT  1 = test-time augmentation (flips/scales, slower, often finds more)

Frontend env: VITE_API_BASE_URL=http://localhost:8000
"""

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from ultralytics import YOLO
from PIL import Image, ImageOps
import io, logging, os

from scoring import assess, detection_severity, SCORING_VERSION
from segmentation import attach, polygon_area, simplify
from api import api_app, UPLOAD_DIR   # accounts, reports, road history (SQLite)

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
log = logging.getLogger("roadwatch")

MODEL_PATH = os.getenv("ROADWATCH_MODEL", "best.pt")
# Optional YOLO segmentation model: adds each defect's outline and measures its real area.
def _default_seg():
    if os.path.exists("rfdetr_seg.pth"):
        return "rfdetr_seg.pth"
    return "seg.pt" if os.path.exists("seg.pt") else None
SEG_MODEL_PATH = os.getenv("ROADWATCH_SEG_MODEL") or _default_seg()
# The detector decides what is damage; segmentation adds the outline. An outline that overlaps no
# detection is only shown when the segmentation model is at least this confident on its own.
SEG_EXTRA_CONF = float(os.getenv("ROADWATCH_SEG_EXTRA_CONF", "0.5"))
# Detections below this confidence are ignored. 0.25 is the Ultralytics default;
# tune it with the F1-confidence curve (F1_curve.png) from your training run.
# 0.10 (the old value) let through many false positives that dragged scores down.
CONF_THRESHOLD = float(os.getenv("ROADWATCH_CONF", "0.25"))
IOU_THRESHOLD = float(os.getenv("ROADWATCH_IOU", "0.5"))
# The segmentation model is weaker (mask mAP50 ~0.29), so it gets a lower cut-off; its outlines
# only attach to detections that overlap them, so this lets more real outlines through safely.
# RF-DETR (mask mAP50 0.475) is stronger and its scores run lower than YOLO's, so it gets its own default.
_SEG_IS_RFDETR = bool(SEG_MODEL_PATH and SEG_MODEL_PATH.endswith(".pth"))
SEG_CONF = float(os.getenv("ROADWATCH_SEG_CONF", "0.3" if _SEG_IS_RFDETR else "0.15"))
IMGSZ = int(os.getenv("ROADWATCH_IMGSZ", "640"))
AUGMENT = os.getenv("ROADWATCH_AUGMENT", "0").strip().lower() in {"1", "true", "yes"}

app = FastAPI(title="RoadWatch Inference API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Database API (/api/...) and stored photos (/uploads/...)
app.mount("/api", api_app)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

log.info("Loading YOLO model from %s …", MODEL_PATH)
try:
    model = YOLO(MODEL_PATH)
    log.info("Model loaded. Classes: %s", list(model.names.values()))
except Exception as exc:
    log.error("Failed to load model: %s", exc)
    raise

seg_model = None
if SEG_MODEL_PATH and _SEG_IS_RFDETR:
    try:
        from rfdetr_seg import RFDETRSegmenter
        seg_model = RFDETRSegmenter(SEG_MODEL_PATH)
        log.info("RF-DETR segmentation model loaded from %s.", SEG_MODEL_PATH)
    except Exception as exc:
        log.warning("RF-DETR model %s could not be loaded (%s). Install it with: pip install rfdetr", SEG_MODEL_PATH, exc)
        seg_model = None
        if os.path.exists("seg.pt") and not os.getenv("ROADWATCH_SEG_MODEL"):
            SEG_MODEL_PATH, _SEG_IS_RFDETR, SEG_CONF = "seg.pt", False, float(os.getenv("ROADWATCH_SEG_CONF", "0.15"))
            log.info("Falling back to seg.pt for outlines.")
if SEG_MODEL_PATH and not _SEG_IS_RFDETR:
    try:
        seg_model = YOLO(SEG_MODEL_PATH)
        log.info("Segmentation model loaded from %s. Classes: %s", SEG_MODEL_PATH, list(seg_model.names.values()))
    except Exception as exc:
        log.warning("Segmentation model %s could not be loaded (%s); continuing with boxes only.", SEG_MODEL_PATH, exc)
        seg_model = None


def _polygons(result):
    """Normalised outlines from a YOLO segmentation result (empty when it has no masks)."""
    masks = getattr(result, "masks", None)
    if masks is None:
        return []
    return [simplify(p.tolist() if hasattr(p, "tolist") else p) for p in masks.xyn]

# Scoring (quality score, category, severity) lives in scoring.py.

# ── endpoints ───────────────────────────────────────────────────────────────

@app.get("/")
def health():
    return {
        "status": "ok",
        "model": MODEL_PATH,
        "classes": list(model.names.values()),
        "conf_threshold": CONF_THRESHOLD,
        "seg_conf_threshold": SEG_CONF,
        "imgsz": IMGSZ,
        "augment": AUGMENT,
        "scoring_version": SCORING_VERSION,
        "segmentation_model": SEG_MODEL_PATH if seg_model is not None else None,
    }

@app.post("/predict")
async def predict(image: UploadFile = File(...)):
    log.info("Received image: %s  size=%s", image.filename, image.size)

    raw = await image.read()
    try:
        pil = Image.open(io.BytesIO(raw))
        pil = ImageOps.exif_transpose(pil).convert("RGB")   # respect phone rotation
    except Exception:
        raise HTTPException(status_code=400, detail="Could not decode image.")

    orig_w, orig_h = pil.size
    log.info("Running inference (conf=%.2f, imgsz=%d, augment=%s) …", CONF_THRESHOLD, IMGSZ, AUGMENT)
    # YOLO letterboxes to imgsz itself; passing the full image keeps thin cracks sharp.
    results = model.predict(source=pil, conf=CONF_THRESHOLD, iou=IOU_THRESHOLD,
                            imgsz=IMGSZ, augment=AUGMENT, verbose=False)
    r = results[0]
    own_polygons = _polygons(r)   # set when the detection model is itself a segmentation model

    detections = []
    for box in r.boxes:
        cls_id  = int(box.cls[0])
        name    = model.names[cls_id]
        conf    = float(box.conf[0])
        xywhn   = box.xywhn[0].tolist()          # [x_c, y_c, w, h] normalised
        xyxy    = box.xyxy[0].tolist()            # pixel coords on the original image
        area    = (xywhn[2] * xywhn[3])          # fraction of image area

        detections.append({
            "bbox_area_ratio":   round(area, 4),
            "class_id":          cls_id,
            "class_name":        name,
            "confidence":        round(conf, 4),
            "affected_area_ratio": round(area, 4),
            "bbox":              [round(v, 4) for v in xywhn],   # normalised
            "bbox_pixel":        [round(v, 1) for v in xyxy],    # pixel
        })
        if len(own_polygons) == len(r.boxes):
            detections[-1]["polygon"] = own_polygons[len(detections) - 1]

    # Separate segmentation model: run it and give each detection the outline that overlaps it.
    segments = []
    if seg_model is not None and _SEG_IS_RFDETR:
        segments = seg_model.predict(pil, threshold=SEG_CONF)
    elif seg_model is not None:
        rs = seg_model.predict(source=pil, conf=SEG_CONF, iou=IOU_THRESHOLD, imgsz=IMGSZ, verbose=False)[0]
        polys = _polygons(rs)
        for k, box in enumerate(rs.boxes):
            if k >= len(polys) or len(polys[k]) < 3:
                continue
            segments.append({
                "class_name": seg_model.names[int(box.cls[0])],
                "confidence": round(float(box.conf[0]), 4),
                "polygon": polys[k],
            })
    if seg_model is not None:
        found = len(segments)
        segments = [s for s in attach(detections, segments) if s["confidence"] >= SEG_EXTRA_CONF]
        log.info("Segmentation: %d outlines, %d matched a detection",
                 found, sum(1 for d in detections if d.get("polygon")))

    # With an outline, the damaged area is the outline's area, not the (larger) box area.
    for d in detections:
        if d.get("polygon"):
            d["affected_area_ratio"] = round(min(polygon_area(d["polygon"]), d["bbox_area_ratio"]), 4)
    for seg in segments:
        seg["affected_area_ratio"] = round(polygon_area(seg["polygon"]), 4)
        seg["severity"] = detection_severity(seg["class_name"], seg["affected_area_ratio"])

    assessment = assess(detections)
    for d, sev in zip(detections, assessment["severities"]):
        d["severity"] = sev                      # from damage type x size, not confidence
    quality_score    = assessment["quality_score"]
    quality_category = assessment["quality_category"]

    # severity summary
    sev_counts = {"high": 0, "medium": 0, "low": 0}
    for d in detections:
        sev_counts[d["severity"]] += 1

    # damage-type summary
    type_counts: dict[str, int] = {}
    for d in detections:
        type_counts[d["class_name"]] = type_counts.get(d["class_name"], 0) + 1

    # human-readable summary
    if detections:
        # "Primary" = the defect that took the most off the score, not just the most confident one.
        worst = max(assessment["breakdown"], key=lambda b: b["deduct"])
        top = detections[worst["index"]]
        summary = (
            f"Detected {len(detections)} road defect{'s' if len(detections)>1 else ''}. "
            f"Most serious: {worst['size']} {worst['damage_type'].replace('_',' ')} "
            f"({top['severity']} severity, {top['confidence']*100:.0f}% confidence). "
            f"Road quality score: {quality_score}/100 — {quality_category}."
        )
    else:
        summary = "No road damage was detected above the confidence threshold."

    log.info(
        "Done. detections=%d  quality=%.1f  category=%s",
        len(detections), quality_score, quality_category
    )

    return {
        "detections":      detections,
        "count":           len(detections),
        "quality_score":   quality_score,
        "quality_category": quality_category,
        "quality_color":   assessment["quality_color"],
        "scoring_version": assessment["scoring_version"],
        "score_breakdown": {
            "total_deduct": assessment["total_deduct"],
            "detections":   assessment["breakdown"],
        },
        "severity_summary": sev_counts,
        "damage_type_summary": type_counts,
        "summary":         summary,
        "recommendations": assessment["recommendations"],
        "segments":        segments,              # outlines that matched no detection box
        "segmentation_model": SEG_MODEL_PATH if seg_model is not None else None,
        "image_width":     orig_w,
        "image_height":    orig_h,
    }


if __name__ == "__main__":
    import uvicorn
    print("\n  RoadWatch backend:  http://localhost:8000      (API test page: http://localhost:8000/docs)\n")
    uvicorn.run(app, host="127.0.0.1", port=8000, reload=False)
