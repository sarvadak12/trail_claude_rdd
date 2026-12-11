# RoadWatch: Road Damage Detection, Quality Assessment and Historical Analysis

RoadWatch is a web app where a user uploads a road photo. A YOLOv8 model finds the damage, the backend gives the road a **Road Condition Index (0–100)**, and each report is linked to a **road patch** (all reports within about 75 m) so the patch's condition can be followed over time on charts and a map.

## Features

- **Damage detection**: YOLOv8 fine-tuned on RDD2022. Detects potholes, longitudinal, transverse and alligator cracks, and other surface damage.
- **Quality assessment**: a deduct-value score inspired by PCI (ASTM D6433). Shows a per-defect breakdown, severity and maintenance recommendations.
- **Location**: from the photo's EXIF GPS, the browser's GPS, or entered by hand.
- **Historical analysis**: per-road timelines, deterioration trend (Improving / Stable / Deteriorating), damage-type breakdown, a map coloured by condition, and an admin dashboard.
- **Reports**: saved per user (private or public), with PDF/JSON export and a public manual report form.
- **Self-contained**: one Python backend with a SQLite database and local photo storage — no cloud account needed.

## Architecture

```
React (Vite) frontend  ──────────────▶  FastAPI backend (python app.py, port 8000)
                                          ├─ POST /predict     YOLOv8 + scoring.py
                                          ├─ /api/...          accounts, reports, road history (api.py)
                                          └─ /uploads/...      stored photos
                                                   │
                                                   ▼
                                     SQLite database  backend/roadwatch.db  (db.py)
                                          ├─ users              email + hashed password, role
                                          ├─ road_areas         one row per ~75 m road patch
                                          ├─ road_reports       one row per analysed photo (lat/lng, image URL)
                                          ├─ damage_detections  one row per detected defect
                                          └─ quality_history    score timeline per patch
```

There is nothing to install or configure for the database: `roadwatch.db` and the `uploads/`
folder are created the first time the backend starts.

## Model

| Item | Value |
|---|---|
| Architecture | YOLOv8 (Ultralytics 8.4), 640 × 640 input |
| Dataset | RDD2022 (5 classes: D00 longitudinal crack, D10 transverse crack, D20 alligator crack, D40 pothole, D44 other corruption) |
| Training | 100 epochs on Kaggle, batch 8, pretrained weights; best epoch 78 |
| Precision | 0.665 |
| Recall | 0.578 |
| mAP@0.5 | 0.621 |
| mAP@0.5:0.95 | 0.341 |

These are the validation metrics stored inside `backend/best.pt`.

### Segmentation model (optional outlines)

| Item | Value |
|---|---|
| File | `backend/seg.pt` (loaded automatically when present) |
| Architecture | YOLO26n-seg (Ultralytics 8.4.180), same 5 classes |
| Box mAP@0.5 / mask mAP@0.5 | 0.275 / 0.286 |

The detection model decides what counts as damage. The segmentation model adds the exact outline
of each detected defect, which is drawn on the output image and used to measure the damaged area
(outline area instead of box area) for the quality score. Outlines that overlap no detection are only
shown when the segmentation model is at least 50 % confident (`ROADWATCH_SEG_EXTRA_CONF`).

Inference uses a confidence threshold of **0.25** and an NMS IoU of 0.5. You can change both without editing code (see "Run it" below). For the best threshold, pick the confidence where your training run's `F1_curve.png` peaks.

## Quality score: Road Condition Index (RCI-v3.0)

Everything lives in [`backend/scoring.py`](backend/scoring.py), which is the only place a score is calculated.
RCI-v3 is stricter than v2: v2 could give 90/100 to a photo where much of the road was damaged.

**1. Deduct per defect.**

```
deduct = 40 × type_weight × size_factor × (0.6 + 0.4 × confidence)
```

Confidence only softens a deduct a little: a defect that passed the detection threshold is treated as real damage.

| Damage type | Type weight |
|---|---|
| Pothole | 1.0 |
| Alligator crack | 0.8 |
| Transverse crack | 0.5 |
| Longitudinal crack | 0.4 |
| Other corruption (D44) | 0.3 |

| Size (damage-mask area / image area) | Size factor |
|---|---|
| Small (< 0.5 %) | 0.5 |
| Medium (0.5–2 %) | 0.8 |
| Large (≥ 2 %) | 1.0 |

The model's class codes (such as `D40_pothole`) are mapped to these names first, by `canonical()`.

**2. Diminishing returns.** Deducts are sorted from largest to smallest and multiplied by 1, 0.8, 0.64 and so on, in the spirit of PCI's corrected deduct value.

**3. Damaged-area deduct (distress density).** The union of all damage masks gives the share of the photo that is damaged. It costs up to 35 more points, all 35 at 20 % or more of the photo.

**4. Severity caps.** Any high-severity defect caps the score at 59 (Poor at best); any medium-severity defect caps it at 79 (Fair at best).

**5. Category.** `score = 100 − total` (after the cap) gives **Good** (≥ 80), **Fair** (60–79), **Poor** (40–59) and **Critical** (< 40).

**Severity** (low / medium / high) is worked out from `type_weight × size_factor` (high ≥ 0.6, medium ≥ 0.3). It does **not** use model confidence, because confidence measures how sure the model is, not how bad the damage is.

**Worked examples** (these are also checked in `backend/test_scoring.py`):

| Detections | Calculation | Score |
|---|---|---|
| One small longitudinal crack (0.3 %), 50 % confidence | 100 − 40×0.4×0.5×0.8 − 35×0.003/0.2 = 100 − 6.4 − 0.5 | **93.1 (Good)** |
| One large pothole (3 %), 80 % confidence | 100 − 40×1.0×1.0×0.92 − 35×0.03/0.2 = 100 − 36.8 − 5.25 | **57.9 (Poor)** |

## Geolocation and historical analysis

Location comes from the photo's EXIF GPS, the browser's GPS, or is entered by hand, and is stored as
latitude/longitude on the report.

When a report with coordinates is saved, `find_or_create_area()` in `db.py` measures the
great-circle (haversine) distance to every nearby road patch and attaches the report to the closest
one within 75 m; if there is none, the report starts a new patch.

After every save or delete, `refresh_area()` recomputes the patch's report count, contributors,
current and previous score, condition and trend, and the score is added to `quality_history`.

The trend compares the latest score with the average of up to three earlier scores. A change of more
than 5 points either way counts as **Improving** or **Deteriorating**; otherwise it is **Stable**.

The backend re-scores every saved analysis from its detections, so saved scores always follow
`scoring.py`, even if a client sends something else.

## Accounts

Email + password. Passwords are stored as salted PBKDF2-SHA256 hashes; signing in returns a signed
token that the frontend sends with each request. **The first account registered becomes admin.**
Other tools (run inside `backend/`):

```bash
python db.py make-admin someone@example.com
python db.py reset-password someone@example.com NewPassword123
```

Reports saved by signed-in users are private unless "Share publicly" is ticked; anonymous reports
from the public report form are always public and unrated (no model run).

## Run it

### 1. Backend
```bash
cd backend
python -m venv .venv && .venv\Scripts\activate      # Windows  (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
python app.py                                       # open http://localhost:8000/docs
python -m pytest -q                                 # scoring + API tests (needs: pip install pytest)
```

Optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `ROADWATCH_CONF` | 0.25 | Confidence threshold |
| `ROADWATCH_IOU` | 0.5 | NMS IoU |
| `ROADWATCH_MODEL` | `best.pt` | Model weights file |
| `ROADWATCH_DB` | `backend/roadwatch.db` | Database file |
| `ROADWATCH_UPLOADS` | `backend/uploads` | Photo folder |
| `ROADWATCH_SECRET` | auto-generated | Key used to sign login tokens |

### 2. Frontend
The frontend talks to `http://localhost:8000` by default. To use another address, create
`frontend/.env.local` with `VITE_API_BASE_URL=http://...`. Then run:
```bash
cd frontend
npm install
npm run dev
```

## API

`POST /predict` takes `multipart/form-data` with an `image` field. It returns:

```json
{
  "detections": [{ "class_name": "pothole", "confidence": 0.8, "severity": "high",
                   "affected_area_ratio": 0.12, "bbox": [0.5, 0.6, 0.4, 0.3] }],
  "quality_score": 57.9, "quality_category": "Poor", "quality_color": "#f97316",
  "scoring_version": "RCI-v3.0",
  "score_breakdown": { "total_deduct": 42.05, "coverage": 0.03, "coverage_deduct": 5.25, "cap": null, "detections": [ ... ] },
  "severity_summary": { "high": 1, "medium": 0, "low": 0 },
  "damage_type_summary": { "pothole": 1 },
  "recommendations": [ "..." ],
  "summary": "Detected 1 road defect. ..."
}
```

`GET /` is a health check and lists the model's classes and the current thresholds.

Database endpoints (all JSON; send `Authorization: Bearer <token>` when signed in):

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | Create account / sign in → `{token, user}` |
| GET, PATCH | `/api/auth/me` | Current user (+ report counts) / change name |
| POST | `/api/auth/password` | Change password |
| GET | `/api/reports` | List reports. Filters: `quality_category`, `damage_type`, `road_area_id`, `search`, `mine`, `has_location`, `sort`, `order`, `page`, `limit` |
| POST | `/api/reports` | Save a report: multipart with `data` (JSON) and optional `image` |
| GET, PATCH, DELETE | `/api/reports/{id}` | One report / change status or visibility / delete (owner or admin) |
| GET | `/api/detections` | Detected defects (`damage_type`, `severity`) |
| GET | `/api/road-areas` | Road patches (`with_reports=1`) |
| GET | `/api/road-areas/{id}` | One patch with its full score history |
| GET | `/api/users` | All accounts (admin only) |

## Project structure

```
backend/   app.py (FastAPI + model), scoring.py (RCI), api.py (REST API), db.py (SQLite),
           test_scoring.py, test_api.py, best.pt
frontend/  React + Vite + Tailwind; pages/ (Upload, RoadHistory, DeteriorationTracking,
           RoadMap, Reports, Admin …), services/api.js (all backend calls)
supabase_legacy/  the old Supabase schema (no longer used; kept for reference)
```

## Known limitations

- Each image is judged on its own. Bounding-box area is only an approximation of the damaged area, especially for long, thin cracks; a segmentation model would measure it more accurately.
- Photos are served from `/uploads/` without a login check. A report marked "private" hides the record, but anyone who has the exact image URL can still open the photo.
- SQLite suits a single server and a demo. For many simultaneous users, the same tables can move to PostgreSQL (with PostGIS for map queries).
- There are no password-reset emails; an admin resets passwords from the command line.
