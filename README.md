# RoadWatch: Road Damage Detection, Quality Assessment and Historical Analysis

RoadWatch is a web app where a user uploads a road photo. A YOLOv8 model finds the damage, the backend gives the road a **Road Condition Index (0–100)**, and each report is linked to a **road patch** (all reports within about 75 m) so the patch's condition can be followed over time on charts and a map.

## Features

- **Damage detection**: YOLOv8 fine-tuned on RDD2022. Detects potholes, longitudinal, transverse and alligator cracks, and other surface damage.
- **Quality assessment**: a deduct-value score inspired by PCI (ASTM D6433). Shows a per-defect breakdown, severity and maintenance recommendations.
- **Location**: from the photo's EXIF GPS, the browser's GPS, or entered by hand.
- **Historical analysis**: per-road timelines, deterioration trend (Improving / Stable / Deteriorating), damage-type breakdown, a map coloured by condition, and an admin dashboard.
- **Reports**: saved per user (private or public), with PDF/JSON export and a public manual report form.

## Architecture

```
React (Vite) frontend ──image──▶ FastAPI backend (YOLOv8 + scoring.py)
        │                                   │
        │◀──── detections, score, breakdown ┘
        │
        └──save report──▶ Supabase (PostgreSQL + PostGIS + Storage + Auth)
                             ├─ road_areas        one row per ~75 m road patch
                             ├─ road_reports      one row per analysed photo
                             ├─ damage_detections one row per detected defect
                             └─ quality_history   score timeline per patch (filled by trigger)
```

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

Inference uses a confidence threshold of **0.25** and an NMS IoU of 0.5. You can change both without editing code (see "Run it" below). For the best threshold, pick the confidence where your training run's `F1_curve.png` peaks.

## Quality score: Road Condition Index (RCI-v2.0)

Everything lives in [`backend/scoring.py`](backend/scoring.py), which is the only place a score is calculated.

**1. Deduct per defect.**

```
deduct = 40 × type_weight × size_factor × confidence
```

| Damage type | Type weight |
|---|---|
| Pothole | 1.0 |
| Alligator crack | 0.8 |
| Transverse crack | 0.5 |
| Longitudinal crack | 0.4 |
| Other corruption (D44) | 0.3 |

| Size (box area / image area) | Size factor |
|---|---|
| Small (< 2 %) | 0.4 |
| Medium (2–8 %) | 0.7 |
| Large (≥ 8 %) | 1.0 |

The model's class codes (such as `D40_pothole`) are mapped to these names first, by `canonical()`.

**2. Diminishing returns.** Deducts are sorted from largest to smallest and multiplied by 1, 0.7, 0.49 and so on, in the spirit of PCI's corrected deduct value. One large pothole therefore outweighs twenty hairline cracks.

**3. Score and category.** `score = 100 − total` gives the categories **Good** (≥ 80), **Fair** (60–79), **Poor** (40–59) and **Critical** (< 40).

**Severity** (low / medium / high) is worked out from `type_weight × size_factor`. It does **not** use model confidence, because confidence measures how sure the model is, not how bad the damage is.

**Worked examples** (these are also checked in `backend/test_scoring.py`):

| Detections | Calculation | Score |
|---|---|---|
| One large pothole, 80 % confidence | 100 − 40×1.0×1.0×0.8 = 100 − 32 | **68.0 (Fair)** |
| Two such potholes | 100 − (32 + 32×0.7) | **45.6 (Poor)** |

## Historical analysis

When a signed-in user saves a report that has coordinates, `find_or_create_road_area()` attaches it to the nearest road patch within 75 m, or creates a new patch.

A database trigger (from `roadwatch_v2_migration.sql`) then:
- adds the score to `quality_history`
- recomputes the patch's report count, contributors, current and previous score, condition and trend

The trend compares the latest score with the average of up to three earlier scores. A change of more than 5 points either way counts as **Improving** or **Deteriorating**.

## Run it

### 1. Database (Supabase)
In the Supabase SQL editor, run these files in order:
1. `supabase_setup.sql`
2. `roadwatch_per_road_migration.sql`
3. `roadwatch_v2_migration.sql`
4. *(optional)* `optional_report_privacy.sql`

To make yourself an admin:
```sql
UPDATE public.profiles SET role = 'admin'
WHERE id = (SELECT id FROM auth.users WHERE email = 'you@example.com');
```

### 2. Backend
```bash
cd backend
python -m venv .venv && .venv\Scripts\activate      # Windows  (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
python app.py                                       # http://localhost:8000
python -m pytest -q                                 # scoring tests (needs: pip install pytest)
```

Optional environment variables:

| Variable | Default | Purpose |
|---|---|---|
| `ROADWATCH_CONF` | 0.25 | Confidence threshold |
| `ROADWATCH_IOU` | 0.5 | NMS IoU |
| `ROADWATCH_MODEL` | `best.pt` | Model weights file |

### 3. Frontend
Create `frontend/.env.local`:
```
VITE_API_BASE_URL=http://localhost:8000
VITE_SUPABASE_URL=https://<your-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<your anon key>
```
Then run:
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
  "quality_score": 68.0, "quality_category": "Fair", "quality_color": "#eab308",
  "scoring_version": "RCI-v2.0",
  "score_breakdown": { "total_deduct": 32.0, "detections": [ ... ] },
  "severity_summary": { "high": 1, "medium": 0, "low": 0 },
  "damage_type_summary": { "pothole": 1 },
  "recommendations": [ "..." ],
  "summary": "Detected 1 road defect. ..."
}
```

`GET /` is a health check and lists the model's classes and the current thresholds.

## Project structure

```
backend/   app.py (FastAPI), scoring.py (RCI), test_scoring.py, best.pt
frontend/  React + Vite + Tailwind; pages/ (Upload, RoadHistory, DeteriorationTracking,
           RoadMap, Reports, Admin …), services/api.js (backend + Supabase calls)
*.sql      Supabase schema and migrations
```

## Known limitations

- Each image is judged on its own. Bounding-box area is only an approximation of the damaged area, especially for long, thin cracks; a segmentation model would measure it more accurately.
- Images are stored in a public bucket. A report marked "private" hides the record, but anyone who has the image URL can still open the photo.
- Reports saved before RCI-v2 keep the scores from the old formula (`scoring_version = 'PCI-v1.0'`).
