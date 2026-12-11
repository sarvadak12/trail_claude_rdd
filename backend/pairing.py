"""
Pair YOLOv8 boxes with RF-DETR masks so that every defect has BOTH a box and a mask.

    YOLOv8 (detector)  -> decides where the damage is (boxes)
    RF-DETR Seg        -> gives the pixel outline (masks)

Rules
  1. Every YOLO box gets a mask INSIDE it:
       a. the RF-DETR masks that overlap the box, cut to the box;
       b. if none: RF-DETR is run again on a crop around the box with a low threshold;
       c. if still none: a simple image-processing outline of the dark damage pixels in the box,
          on a copy of the photo cleaned by Geodesic Shadow Removal (GSR) first (shadow.py).
  2. Every confident RF-DETR mask that no YOLO box covers gets a box AROUND it:
       a. YOLO is run again on a crop around the mask with a low threshold and its best-matching
          box is used;
       b. if YOLO still finds nothing there, the tight box around the mask is used.
  3. Defects whose boxes overlap, or sit inside each other, are combined into one defect.

  3. A YOLO box that RF-DETR does not confirm (its mask had to come from image processing) is
     kept only when YOLO alone is at least 40 % sure - weak, unconfirmed boxes are dropped.
  4. Boxes that overlap or sit inside each other are merged into ONE defect.

So no defect is ever shown with only a box or only a mask, and no defect is drawn twice. Each defect records where its box
and mask came from ("box_source", "mask_source") for transparency.

Masks are boolean numpy arrays at full image size; boxes are pixel [x1, y1, x2, y2].
"""

from __future__ import annotations

import numpy as np

from rfdetr_seg import mask_to_polygon

MIN_PIXELS = 12          # a mask cut to a box needs at least this many pixels to count
USED_FRACTION = 0.5      # a mask is "covered" by boxes when at least half of it lies inside them
CROP_PAD = 0.15          # crops around a box / mask are padded by 15% on each side


def clip_box(b, w, h):
    x1, y1, x2, y2 = b
    return [max(0, int(np.floor(x1))), max(0, int(np.floor(y1))),
            min(w, int(np.ceil(x2))), min(h, int(np.ceil(y2)))]


def pad_box(b, w, h, pad=CROP_PAD):
    x1, y1, x2, y2 = b
    dx, dy = (x2 - x1) * pad, (y2 - y1) * pad
    return clip_box([x1 - dx, y1 - dy, x2 + dx, y2 + dy], w, h)


def mask_box(mask):
    ys, xs = np.nonzero(mask)
    return [float(xs.min()), float(ys.min()), float(xs.max() + 1), float(ys.max() + 1)]


def box_iou(a, b) -> float:
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def inside(mask, box):
    """The part of `mask` that lies inside `box`."""
    h, w = mask.shape
    x1, y1, x2, y2 = clip_box(box, w, h)
    out = np.zeros_like(mask)
    out[y1:y2, x1:x2] = mask[y1:y2, x1:x2]
    return out


def classic_mask(rgb: np.ndarray, box) -> np.ndarray:
    """Last resort: outline of the dark damage pixels in the box (cracks and potholes are darker
    than the road around them). Black-hat filter + Otsu threshold + clean-up."""
    import cv2

    h, w = rgb.shape[:2]
    x1, y1, x2, y2 = clip_box(box, w, h)
    out = np.zeros((h, w), bool)
    if x2 - x1 < 3 or y2 - y1 < 3:
        out[y1:y2, x1:x2] = True
        return out
    gray = cv2.cvtColor(np.ascontiguousarray(rgb[y1:y2, x1:x2]), cv2.COLOR_RGB2GRAY)
    k = max(5, (min(x2 - x1, y2 - y1) // 6) | 1)
    dark = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    dark = cv2.GaussianBlur(dark, (3, 3), 0)
    _, m = cv2.threshold(dark, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8), iterations=2)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:
        keep = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        out[y1:y2, x1:x2] = lab == keep
    if out.sum() < MIN_PIXELS:            # nothing stands out: mark the centre of the box
        cx1, cy1 = x1 + (x2 - x1) // 4, y1 + (y2 - y1) // 4
        out[cy1:cy1 + max(1, (y2 - y1) // 2), cx1:cx1 + max(1, (x2 - x1) // 2)] = True
    return out


MERGE_IOU = 0.15           # same type: boxes overlapping this much are one defect
MERGE_CONTAIN = 0.4        # same type: or the smaller box is this much inside the bigger one
MERGE_CONTAIN_OTHER = 0.7  # different types: only when one box is almost entirely inside the other


def pair(rgb, boxes, masks, seg_on_crop=None, det_on_crop=None, extra_conf=0.4, solo_conf=0.4):
    """
    rgb:    HxWx3 uint8 image
    boxes:  YOLO detections [{"xyxy": [x1,y1,x2,y2], "class_name", "confidence"}]
    masks:  RF-DETR segments [{"mask": HxW bool, "class_name", "confidence"}]
    seg_on_crop(box) -> list of masks (full-size bool arrays) found by RF-DETR in a crop, or None
    det_on_crop(box) -> list of {"xyxy", "class_name", "confidence"} found by YOLO in a crop, or None
    solo_conf: a YOLO box whose mask RF-DETR could not confirm is kept only at this confidence
    Returns defects: [{"xyxy", "polygon", "class_name", "confidence", "box_source", "mask_source",
                       "mask_confidence", "merged_count"?}]
    Overlapping or nested boxes are merged into one defect (see should_merge).
    """
    h, w = rgb.shape[:2]
    covered = np.zeros(len(masks), float)       # pixels of each mask inside some YOLO box
    sizes = np.array([float(m["mask"].sum()) for m in masks]) if masks else np.zeros(0)
    defects = []
    clean = None                                # shadow-free copy for the image-processing outline

    # 1. every YOLO box gets a mask inside it
    for det in boxes:
        box = det["xyxy"]
        union = np.zeros((h, w), bool)
        best_conf, hits = 0.0, 0
        for j, seg in enumerate(masks):
            part = inside(seg["mask"], box)
            n = float(part.sum())
            if n >= MIN_PIXELS:
                union |= part
                covered[j] += n
                hits += 1
                best_conf = max(best_conf, seg["confidence"])
        source = "rfdetr" if hits else None
        if not hits and seg_on_crop is not None:
            for m in seg_on_crop(box) or []:
                part = inside(m, box)
                if part.sum() >= MIN_PIXELS:
                    union |= part
                    source = "rfdetr_crop"
        if source is None:
            if clean is None:                   # shadows removed once per photo, only if needed
                from shadow import geodesic_shadow_removal
                clean = geodesic_shadow_removal(rgb)[0]
            union = classic_mask(clean, box)
            source = "image_outline"
        if union.sum() < 3:                     # degenerate: the box itself is the outline
            x1, y1, x2, y2 = clip_box(box, w, h)
            union[y1:y2, x1:x2] = True
            source = "box"
        defects.append({**det, "mask": union, "box_source": "yolo", "mask_source": source,
                         "mask_confidence": round(best_conf, 4) if best_conf else None})

    # 2. every confident mask that no box covers gets a box around it
    for j, seg in enumerate(masks):
        if sizes[j] == 0 or covered[j] / sizes[j] >= USED_FRACTION or seg["confidence"] < extra_conf:
            continue
        mb = mask_box(seg["mask"])
        box, src = mb, "mask_bounds"
        if det_on_crop is not None:
            cands = [d for d in (det_on_crop(mb) or []) if box_iou(d["xyxy"], mb) >= 0.3]
            if cands:
                box, src = max(cands, key=lambda d: box_iou(d["xyxy"], mb))["xyxy"], "yolo_crop"
        m = inside(seg["mask"], box) if src == "yolo_crop" else seg["mask"]
        if m.sum() < 3:
            m = seg["mask"]
        defects.append({"xyxy": [float(v) for v in box], "class_name": seg["class_name"],
                        "confidence": seg["confidence"], "mask": m, "box_source": src,
                        "mask_source": "rfdetr", "mask_confidence": seg["confidence"]})

    # 3. a YOLO box that RF-DETR does not confirm must be strong on its own
    defects = [d for d in defects
               if d["mask_source"] in ("rfdetr", "rfdetr_crop") or d["confidence"] >= solo_conf]

    # 4. overlapping / nested boxes are one defect
    defects = merge_overlapping(defects, w, h)

    # 5. outlines
    out = []
    for d in defects:
        poly = mask_to_polygon(d.pop("mask"))
        if len(poly) < 3:
            x1, y1, x2, y2 = d["xyxy"]
            poly = [[x1 / w, y1 / h], [x2 / w, y1 / h], [x2 / w, y2 / h], [x1 / w, y2 / h]]
        out.append({**d, "polygon": poly})
    return out


def _area(b):
    return max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])


def _overlap(a, b):
    """(IoU, intersection / smaller box area)"""
    ix = max(0.0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0.0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    if inter <= 0:
        return 0.0, 0.0
    union = _area(a) + _area(b) - inter
    return inter / union, inter / max(1e-9, min(_area(a), _area(b)))


def should_merge(a, b) -> bool:
    """Same damage type: merge when the boxes overlap at all noticeably (IoU >= 0.15) or one
    sits mostly inside the other (>= 40 %). Different types: merge only when one box is almost
    entirely inside the other (>= 70 %), e.g. a crack drawn inside a pothole's box."""
    from scoring import canonical

    iou, contain = _overlap(a["xyxy"], b["xyxy"])
    if canonical(a["class_name"]) == canonical(b["class_name"]):
        return iou >= MERGE_IOU or contain >= MERGE_CONTAIN
    return contain >= MERGE_CONTAIN_OTHER


def merge_overlapping(defects, w, h):
    """Repeatedly join defects whose boxes overlap (see should_merge) into one: the box is the
    union of the boxes, the mask the union of the masks (small gaps closed), the damage type the
    more harmful one, the confidence the highest."""
    import cv2
    from scoring import type_weight

    items = list(defects)
    changed = True
    while changed:
        changed = False
        for i in range(len(items)):
            for j in range(i + 1, len(items)):
                a, b = items[i], items[j]
                if not should_merge(a, b):
                    continue
                worse = a if type_weight(a["class_name"]) >= type_weight(b["class_name"]) else b
                mask = a["mask"] | b["mask"]
                k = max(3, int(0.015 * max(w, h)) | 1)       # join pieces a few pixels apart
                mask = cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((k, k), np.uint8)).astype(bool)
                merged = {
                    **worse,
                    "xyxy": [min(a["xyxy"][0], b["xyxy"][0]), min(a["xyxy"][1], b["xyxy"][1]),
                             max(a["xyxy"][2], b["xyxy"][2]), max(a["xyxy"][3], b["xyxy"][3])],
                    "confidence": max(a["confidence"], b["confidence"]),
                    "mask": inside(mask, [min(a["xyxy"][0], b["xyxy"][0]), min(a["xyxy"][1], b["xyxy"][1]),
                                          max(a["xyxy"][2], b["xyxy"][2]), max(a["xyxy"][3], b["xyxy"][3])]),
                    "box_source": a["box_source"] if a["box_source"] == b["box_source"] else "merged",
                    "mask_source": a["mask_source"] if a["mask_source"] == b["mask_source"] else "merged",
                    "merged_count": a.get("merged_count", 1) + b.get("merged_count", 1),
                }
                items = [x for k_, x in enumerate(items) if k_ not in (i, j)] + [merged]
                changed = True
                break
            if changed:
                break
    return items


def inside_share(box, other):
    """Share of `box` that lies inside `other`."""
    ix = max(0.0, min(box[2], other[2]) - max(box[0], other[0]))
    iy = max(0.0, min(box[3], other[3]) - max(box[1], other[1]))
    return ix * iy / max(1e-9, _area(box))


def drop_on_objects(items, objects, key="xyxy", share=0.5):
    """Remove detections that lie mostly (>= 50 %) on a vehicle or person, i.e. not on the road
    surface. items: dicts with a pixel box under `key`, or a boolean mask under "mask"."""
    if not objects:
        return list(items), 0
    kept = []
    for it in items:
        box = it[key] if key in it else mask_box(it["mask"])
        if not any(inside_share(box, o) >= share for o in objects):
            kept.append(it)
    return kept, len(items) - len(kept)
