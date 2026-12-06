"""
RoadWatch Road Condition Index (RCI) — scoring version RCI-v2.0

Turns YOLO detections into a 0-100 road condition score, a category and a
per-detection severity. Kept separate from app.py so it can be unit-tested
without loading the model.

The idea follows the deduct-value approach of the Pavement Condition Index
(PCI, ASTM D6433), simplified for single images:

  1. Every detection gets a DEDUCT value:

        deduct = MAX_DEDUCT x type_weight x size_factor x confidence

     - type_weight  : how harmful the damage type is (pothole worst).
     - size_factor  : how much of the image the damage covers
                      (bounding-box area / image area), bucketed into
                      small / medium / large.
     - confidence   : the model's certainty. An uncertain detection removes
                      proportionally less from the score ("expected" damage).

  2. Deducts are combined with DIMINISHING RETURNS: sorted largest first,
     the k-th deduct (k = 0, 1, 2 ...) is multiplied by DECAY**k.
     This mirrors PCI's "corrected deduct value": the worst defect dominates,
     and ten tiny cracks do not add up to more than one big pothole.

  3. score = 100 - total_deduct, clamped to [0, 100].

Severity describes how BAD a defect is, so it comes from damage type and size
— not from model confidence (confidence only says how SURE the model is).
"""

from __future__ import annotations

SCORING_VERSION = "RCI-v2.0"

import re

# How harmful each damage type is, relative to a pothole (1.0).
# Keys are canonical names; model classes like "D40_pothole" are mapped by canonical().
TYPE_WEIGHT = {
    "pothole":            1.0,   # D40
    "alligator_crack":    0.8,   # D20 - fatigue cracking: structural, spreads fast
    "transverse_crack":   0.5,   # D10
    "longitudinal_crack": 0.4,   # D00
    "other_corruption":   0.3,   # D44 - surface/marking wear, not structural
}
DEFAULT_TYPE_WEIGHT = 0.5      # any class not listed above


def canonical(class_name: str) -> str:
    """'D40_pothole' -> 'pothole', 'D00_Longitudinal_Crack' -> 'longitudinal_crack'."""
    name = str(class_name or "").strip().lower().replace(" ", "_").replace("-", "_")
    return re.sub(r"^d\d+_", "", name)


def type_weight(class_name: str) -> float:
    return TYPE_WEIGHT.get(canonical(class_name), DEFAULT_TYPE_WEIGHT)

# Size buckets by fraction of the image covered by the bounding box.
SIZE_BUCKETS = [               # (upper bound of area ratio, label, factor)
    (0.02, "small",  0.4),
    (0.08, "medium", 0.7),
    (1.01, "large",  1.0),
]

MAX_DEDUCT = 40.0   # deduct of one large, certain pothole
DECAY = 0.7         # weight of the 2nd, 3rd ... largest deduct: 0.7, 0.49 ...

# Category bands (lower bound inclusive).
CATEGORIES = [
    (80, "Good",     "#22c55e"),
    (60, "Fair",     "#eab308"),
    (40, "Poor",     "#f97316"),
    (0,  "Critical", "#ef4444"),
]


def size_bucket(area_ratio: float) -> tuple[str, float]:
    area_ratio = max(0.0, float(area_ratio or 0.0))
    for upper, label, factor in SIZE_BUCKETS:
        if area_ratio < upper:
            return label, factor
    return SIZE_BUCKETS[-1][1], SIZE_BUCKETS[-1][2]


def detection_severity(class_name: str, area_ratio: float) -> str:
    """low / medium / high from damage type x size (independent of confidence)."""
    _, factor = size_bucket(area_ratio)
    index = type_weight(class_name) * factor
    if index >= 0.6:
        return "high"
    if index >= 0.3:
        return "medium"
    return "low"


def detection_deduct(class_name: str, area_ratio: float, confidence: float) -> float:
    _, factor = size_bucket(area_ratio)
    weight = type_weight(class_name)
    conf = min(max(float(confidence or 0.0), 0.0), 1.0)
    return MAX_DEDUCT * weight * factor * conf


def score_to_category(score: float) -> tuple[str, str]:
    for lower, label, color in CATEGORIES:
        if score >= lower:
            return label, color
    return CATEGORIES[-1][1], CATEGORIES[-1][2]


def recommendations(category: str, rows: list[dict]) -> list[str]:
    """Plain maintenance advice from the category and the defects found."""
    types = {r["damage_type"] for r in rows}
    high = [r for r in rows if r["severity"] == "high"]
    out = []
    if not rows:
        return ["No visible damage. Re-inspect during the routine survey cycle."]
    if category == "Critical":
        out.append("Urgent: schedule repair within days and consider warning signs for road users.")
    elif category == "Poor":
        out.append("Schedule repair within the next few weeks before damage spreads.")
    elif category == "Fair":
        out.append("Plan preventive maintenance and monitor this patch with new reports.")
    else:
        out.append("Minor defects only. Monitor during routine inspections.")
    if "pothole" in types:
        out.append("Potholes: patch (cold-mix as a stop-gap, hot-mix for a lasting fix).")
    if "alligator_crack" in types:
        out.append("Alligator cracking points to base/sub-grade failure: full-depth patching is usually needed.")
    if types & {"longitudinal_crack", "transverse_crack"}:
        out.append("Seal linear cracks to stop water getting in and widening them.")
    if "other_corruption" in types:
        out.append("Surface wear / faded markings: include in the next resurfacing or re-marking round.")
    if len(high) >= 2:
        out.append(f"{len(high)} high-severity defects in one image: inspect the surrounding stretch too.")
    return out


def assess(detections: list[dict]) -> dict:
    """
    detections: [{"class_name", "confidence", "affected_area_ratio"}, ...]

    Returns score, category, color, per-detection severity and a breakdown
    showing exactly how the score was reached (useful for the UI and report).
    """
    rows = []
    for i, d in enumerate(detections):
        name = d["class_name"]
        area = float(d.get("affected_area_ratio") or 0.0)
        conf = float(d.get("confidence") or 0.0)
        size_label, size_factor = size_bucket(area)
        rows.append({
            "index": i,
            "class_name": name,
            "damage_type": canonical(name),
            "confidence": round(conf, 4),
            "affected_area_ratio": round(area, 4),
            "size": size_label,
            "type_weight": type_weight(name),
            "size_factor": size_factor,
            "severity": detection_severity(name, area),
            "deduct": detection_deduct(name, area, conf),
        })

    # Diminishing returns: biggest deduct counts fully, then 0.7, 0.49, ...
    ordered = sorted(rows, key=lambda r: r["deduct"], reverse=True)
    total = 0.0
    for rank, r in enumerate(ordered):
        r["rank_weight"] = round(DECAY ** rank, 4)
        r["applied_deduct"] = r["deduct"] * r["rank_weight"]
        total += r["applied_deduct"]

    score = round(min(100.0, max(0.0, 100.0 - total)), 1)
    category, color = score_to_category(score)

    for r in rows:
        r["deduct"] = round(r["deduct"], 2)
        r["applied_deduct"] = round(r["applied_deduct"], 2)

    return {
        "scoring_version": SCORING_VERSION,
        "quality_score": score,
        "quality_category": category,
        "quality_color": color,
        "total_deduct": round(total, 2),
        "breakdown": rows,                       # in original detection order
        "severities": [r["severity"] for r in rows],
        "recommendations": recommendations(category, rows),
    }
