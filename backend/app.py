"""
RoadWatch inference backend — FastAPI + YOLO (best.pt)

Run:
    pip install -r requirements.txt
    python app.py

Optional environment variables:
    ROADWATCH_MODEL  path to weights     (default best.pt)
    ROADWATCH_CONF   confidence cut-off  (default 0.25)
    ROADWATCH_IOU    NMS IoU threshold   (default 0.5)

Frontend env: VITE_API_BASE_URL=http://localhost:8000
"""

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from ultralytics import YOLO
from PIL import Image, ImageOps
import io, logging, os

from scoring import assess, SCORING_VERSION
from api import api_app, UPLOAD_DIR   # accounts, reports, road history (SQLite)

logging.basicConfig(level=logging.INFO, format="%(levelname)s | %(message)s")
log = logging.getLogger("roadwatch")

MODEL_PATH = os.getenv("ROADWATCH_MODEL", "best.pt")
# Detections below this confidence are ignored. 0.25 is the Ultralytics default;
# tune it with the F1-confidence curve (F1_curve.png) from your training run.
# 0.10 (the old value) let through many false positives that dragged scores down.
CONF_THRESHOLD = float(os.getenv("ROADWATCH_CONF", "0.25"))
IOU_THRESHOLD = float(os.getenv("ROADWATCH_IOU", "0.5"))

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

# Scoring (quality score, category, severity) lives in scoring.py.

# ── endpoints ───────────────────────────────────────────────────────────────

@app.get("/")
def health():
    return {
        "status": "ok",
        "model": MODEL_PATH,
        "classes": list(model.names.values()),
        "conf_threshold": CONF_THRESHOLD,
        "scoring_version": SCORING_VERSION,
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
    log.info("Running inference (conf=%.2f) …", CONF_THRESHOLD)
    # YOLO letterboxes to imgsz itself; passing the full image keeps thin cracks sharp.
    results = model.predict(source=pil, conf=CONF_THRESHOLD, iou=IOU_THRESHOLD,
                            imgsz=640, verbose=False)
    r = results[0]

    detections = []
    for box in r.boxes:
        cls_id  = int(box.cls[0])
        name    = model.names[cls_id]
        conf    = float(box.conf[0])
        xywhn   = box.xywhn[0].tolist()          # [x_c, y_c, w, h] normalised
        xyxy    = box.xyxy[0].tolist()            # pixel coords on the original image
        area    = (xywhn[2] * xywhn[3])          # fraction of image area

        detections.append({
            "class_id":          cls_id,
            "class_name":        name,
            "confidence":        round(conf, 4),
            "affected_area_ratio": round(area, 4),
            "bbox":              [round(v, 4) for v in xywhn],   # normalised
            "bbox_pixel":        [round(v, 1) for v in xyxy],    # pixel
        })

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
        "image_width":     orig_w,
        "image_height":    orig_h,
    }


if __name__ == "__main__":
    import uvicorn
    print("\n  RoadWatch backend:  http://localhost:8000      (API test page: http://localhost:8000/docs)\n")
    uvicorn.run(app, host="127.0.0.1", port=8000, reload=False)
