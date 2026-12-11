"""Every defect must end up with a box AND a mask inside that box (pairing.py)."""
import numpy as np
import cv2
from pairing import pair

W, H = 400, 300


def road():
    img = np.full((H, W, 3), 120, np.uint8)
    cv2.line(img, (60, 60), (140, 140), (30, 30, 30), 4)       # crack A (YOLO + RF-DETR)
    cv2.line(img, (250, 40), (260, 130), (30, 30, 30), 3)      # crack B (YOLO only)
    cv2.circle(img, (300, 230), 25, (25, 25, 25), -1)          # pothole C (RF-DETR only)
    return img


def mask_from(draw):
    m = np.zeros((H, W), np.uint8); draw(m); return m.astype(bool)


def inside_box(poly, box):
    x1, y1, x2, y2 = box
    return all(x1 / W - 1e-3 <= x <= x2 / W + 1e-3 and y1 / H - 1e-3 <= y <= y2 / H + 1e-3 for x, y in poly)


def test_every_defect_has_box_and_mask():
    img = road()
    boxes = [{"xyxy": [50, 50, 150, 150], "class_name": "D00", "confidence": .8},
             {"xyxy": [240, 30, 270, 140], "class_name": "D10", "confidence": .6}]
    masks = [{"mask": mask_from(lambda m: cv2.line(m, (60, 60), (160, 160), 1, 5)), "class_name": "D00", "confidence": .7},
             {"mask": mask_from(lambda m: cv2.circle(m, (300, 230), 25, 1, -1)), "class_name": "D40", "confidence": .6},
             {"mask": mask_from(lambda m: cv2.circle(m, (20, 280), 6, 1, -1)), "class_name": "D40", "confidence": .2}]
    out = pair(img, boxes, masks, seg_on_crop=lambda b: [], det_on_crop=lambda b: [], extra_conf=.4)
    assert len(out) == 3                       # A, B, C; the weak 0.2 mask is ignored
    for d in out:
        assert len(d["polygon"]) >= 3 and inside_box(d["polygon"], d["xyxy"]), d
    a, b, c = out
    assert (a["box_source"], a["mask_source"]) == ("yolo", "rfdetr")
    assert (b["box_source"], b["mask_source"]) == ("yolo", "image_outline")
    assert (c["box_source"], c["mask_source"]) == ("mask_bounds", "rfdetr")


def test_crop_rerun_and_yolo_box_for_mask():
    img = road()
    boxes = [{"xyxy": [240, 30, 270, 140], "class_name": "D10", "confidence": .6}]
    crack_b = mask_from(lambda m: cv2.line(m, (250, 40), (260, 130), 1, 3))
    pothole = {"mask": mask_from(lambda m: cv2.circle(m, (300, 230), 25, 1, -1)), "class_name": "D40", "confidence": .6}
    yolo_c = {"xyxy": [272, 202, 328, 258], "class_name": "D40_pothole", "confidence": .1}
    out = pair(img, boxes, [pothole], seg_on_crop=lambda b: [crack_b], det_on_crop=lambda b: [yolo_c], extra_conf=.4)
    assert out[0]["mask_source"] == "rfdetr_crop"
    assert out[1]["box_source"] == "yolo_crop" and out[1]["xyxy"] == yolo_c["xyxy"]
    for d in out:
        assert inside_box(d["polygon"], d["xyxy"])
