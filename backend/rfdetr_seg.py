"""
RF-DETR segmentation (transformer) for RoadWatch.

Trained in training/roadwatch_yolo26_vs_rfdetr.ipynb (run A). On the same validation photos it
scored mask mAP50 0.475 against 0.325 for the YOLO26n-seg model in seg.pt, and found 58% of the
damage instead of 36%, so it is used for outlines whenever its weights are present.

Setup (once):
    pip install "rfdetr==1.*"
    put rfdetr_seg_best.pth (Kaggle notebook output) in backend/ as rfdetr_seg.pth

The model returns a pixel mask per defect; RoadWatch's frontend and scoring use normalised polygons,
so each mask is turned into the outline of its largest region.
"""

from __future__ import annotations

import logging
import os

import numpy as np

from segmentation import simplify

log = logging.getLogger("roadwatch")

# Class ids follow the COCO files written by the notebook: 0..4 in this order.
CLASS_NAMES = ["D00_longitudinal_crack", "D10_transverse_crack", "D20_alligator_crack",
               "D40_pothole", "D44_other_corruption"]


def mask_to_polygon(mask: np.ndarray):
    """Normalised outline of the largest region of a boolean mask ([] when the mask is empty)."""
    import cv2

    m = np.ascontiguousarray(mask.astype(np.uint8))
    h, w = m.shape[:2]
    if h == 0 or w == 0 or not m.any():
        return []
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return []
    c = max(contours, key=cv2.contourArea)
    if len(c) < 3:
        return []
    pts = [(float(x) / w, float(y) / h) for x, y in c.reshape(-1, 2)]
    return simplify(pts)


class RFDETRSegmenter:
    """Same role as the YOLO segmentation model: a list of outlines with class and confidence."""

    def __init__(self, weights: str):
        import rfdetr  # imported here so the backend still starts without the package

        # Newer rfdetr versions treat a bare file name as a model to download from Roboflow's cache,
        # so always pass the full path of the local weights file.
        weights = os.path.abspath(weights)
        if not os.path.isfile(weights):
            raise FileNotFoundError(f"RF-DETR weights not found: {weights}")
        # The RoadWatch release models (rfdetr-model-v1 / v2) are RF-DETR Seg Large.
        # Override with ROADWATCH_RFDETR_MODEL=RFDETRSegMedium for an older Medium checkpoint.
        wanted = os.getenv("ROADWATCH_RFDETR_MODEL", "RFDETRSegLarge")
        last = None
        for name in dict.fromkeys([wanted, "RFDETRSegLarge", "RFDETRSegMedium", "RFDETRSegPreview"]):
            cls = getattr(rfdetr, name, None)
            if cls is None:
                continue
            try:
                self.model = cls(pretrain_weights=weights)
                self.model_name = name
                break
            except Exception as exc:   # wrong size for these weights: try the next one
                last = exc
                log.info("RF-DETR %s could not load %s (%s)", name, weights, exc)
        else:
            raise RuntimeError(f"no RF-DETR Seg model could load {weights}: {last}")
        try:
            self.model.optimize_for_inference()
        except Exception:  # optional speed-up; not available in every version
            pass
        # Some rfdetr versions number classes from 1 (placeholder class 0). Override if outlines
        # come out with the wrong damage type: ROADWATCH_RFDETR_CLASS_SHIFT=1
        self.shift = int(os.getenv("ROADWATCH_RFDETR_CLASS_SHIFT", "0"))
        self.names = {i: n for i, n in enumerate(CLASS_NAMES)}

    def predict(self, pil_image, threshold: float, return_masks: bool = False):
        """Outlines (and, with return_masks, the full-size boolean masks) of every defect."""
        det = self.model.predict(pil_image, threshold=threshold)
        masks = getattr(det, "mask", None)
        if masks is None:
            return []
        out = []
        for i in range(len(det)):
            raw = int(det.class_id[i])
            if raw >= len(CLASS_NAMES) and self.shift == 0:
                self.shift = 1   # a sixth class id only exists when numbering starts at 1
                log.info("RF-DETR class ids start at 1; shifting them.")
            name = self.names.get(raw - self.shift)
            if name is None:
                continue
            m = np.asarray(masks[i]).astype(bool)
            if return_masks:
                if not m.any():
                    continue
                item = {"class_name": name, "confidence": round(float(det.confidence[i]), 4), "mask": m}
                out.append(item)
                continue
            poly = mask_to_polygon(m)
            if len(poly) < 3:
                continue
            item = {"class_name": name, "confidence": round(float(det.confidence[i]), 4), "polygon": poly}
            xyxy = getattr(det, "xyxy", None)
            if xyxy is not None:
                item["xyxy"] = [float(v) for v in xyxy[i]]   # pixel box from the same prediction
            out.append(item)
        return out
