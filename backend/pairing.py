"""
Pair YOLOv8 boxes with RF-DETR masks so that every defect has BOTH a box and a mask.

    YOLOv8 (detector)  -> decides where the damage is (boxes)
    RF-DETR Seg        -> gives the pixel outline (masks)

Rules
  1. Every YOLO box gets a mask INSIDE it:
       a. the RF-DETR masks that overlap the box, cut to the box;
       b. if none: RF-DETR is run again on a crop around the box with a low threshold;
       c. if still none: a simple image-processing outline of the dark damage pixels in the box.
  2. Every confident RF-DETR mask that no YOLO box covers gets a box AROUND it:
       a. YOLO is run again on a crop around the mask with a low threshold and its best-matching
          box is used;
       b. if YOLO still finds nothing there, the tight box around the mask is used.

So no defect is ever shown with only a box or only a mask. Each defect records where its box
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


def pair(rgb, boxes, masks, seg_on_crop=None, det_on_crop=None, extra_conf=0.4):
    """
    rgb:    HxWx3 uint8 image
    boxes:  YOLO detections [{"xyxy": [x1,y1,x2,y2], "class_name", "confidence"}]
    masks:  RF-DETR segments [{"mask": HxW bool, "class_name", "confidence"}]
    seg_on_crop(box) -> list of masks (full-size bool arrays) found by RF-DETR in a crop, or None
    det_on_crop(box) -> list of {"xyxy", "class_name", "confidence"} found by YOLO in a crop, or None
    Returns defects: [{"xyxy", "polygon", "class_name", "confidence", "box_source", "mask_source",
                       "mask_confidence"}]
    """
    h, w = rgb.shape[:2]
    covered = np.zeros(len(masks), float)       # pixels of each mask inside some YOLO box
    sizes = np.array([float(m["mask"].sum()) for m in masks]) if masks else np.zeros(0)
    defects = []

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
            union = classic_mask(rgb, box)
            source = "image_outline"
        poly = mask_to_polygon(union)
        if len(poly) < 3:                       # degenerate: use the box itself as the outline
            x1, y1, x2, y2 = box
            poly = [[x1 / w, y1 / h], [x2 / w, y1 / h], [x2 / w, y2 / h], [x1 / w, y2 / h]]
            source = "box"
        defects.append({**det, "polygon": poly, "box_source": "yolo", "mask_source": source,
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
        poly = mask_to_polygon(inside(seg["mask"], box) if src == "yolo_crop" else seg["mask"])
        if len(poly) < 3:
            poly = mask_to_polygon(seg["mask"])
        if len(poly) < 3:
            continue
        defects.append({"xyxy": [float(v) for v in box], "class_name": seg["class_name"],
                        "confidence": seg["confidence"], "polygon": poly, "box_source": src,
                        "mask_source": "rfdetr", "mask_confidence": seg["confidence"]})
    return defects
