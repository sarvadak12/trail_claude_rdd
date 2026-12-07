"""
Helpers for combining a YOLO detection model with a YOLO segmentation model.

Segmentation gives each defect's outline (a polygon), not just its box. RoadWatch uses it to
  - draw the outline on the output image, and
  - measure the damaged area exactly (polygon area) for the quality score, instead of the box area,
    which overstates long thin cracks.

All coordinates here are normalised (0..1).
"""

from __future__ import annotations

from scoring import canonical

MAX_POINTS = 80  # enough for a smooth outline, small enough for the JSON response


def polygon_area(points) -> float:
    """Shoelace area of a normalised polygon (fraction of the image)."""
    n = len(points)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def simplify(points, max_points: int = MAX_POINTS):
    """Evenly thin a polygon down to at most `max_points`, rounded to 4 decimals."""
    pts = [(float(x), float(y)) for x, y in points]
    if len(pts) > max_points:
        step = len(pts) / max_points
        pts = [pts[int(i * step)] for i in range(max_points)]
    return [[round(x, 4), round(y, 4)] for x, y in pts]


def box_from_polygon(points):
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return [min(xs), min(ys), max(xs), max(ys)]


def xywh_to_xyxy(b):
    xc, yc, w, h = b
    return [xc - w / 2, yc - h / 2, xc + w / 2, yc + h / 2]


def iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def attach(detections: list[dict], segments: list[dict], min_iou: float = 0.3) -> list[dict]:
    """
    Give each detection the outline of the segment that overlaps it best (same damage type
    preferred). Returns the segments that matched no detection, so they can still be drawn.

    detections: [{"bbox": [xc, yc, w, h], "class_name", ...}]  -> gains "polygon"
    segments:   [{"polygon": [[x, y], ...], "class_name", "confidence"}]
    """
    used = set()
    for det in detections:
        dbox = xywh_to_xyxy(det["bbox"])
        best, best_score = None, 0.0
        for j, seg in enumerate(segments):
            if j in used:
                continue
            score = iou(dbox, box_from_polygon(seg["polygon"]))
            if canonical(seg.get("class_name")) == canonical(det.get("class_name")):
                score += 0.1  # prefer the same damage type when overlaps are close
            if score > best_score:
                best, best_score = j, score
        if best is not None and best_score >= min_iou:
            used.add(best)
            det["polygon"] = segments[best]["polygon"]
    return [seg for j, seg in enumerate(segments) if j not in used]
