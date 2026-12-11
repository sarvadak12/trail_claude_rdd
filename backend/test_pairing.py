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


def test_overlapping_and_nested_boxes_are_combined():
    img = road()
    big = {"xyxy": [40, 40, 200, 200], "class_name": "D44", "confidence": .3}
    inner = {"xyxy": [60, 60, 150, 150], "class_name": "D00", "confidence": .7}
    side = {"xyxy": [140, 50, 220, 160], "class_name": "D00", "confidence": .5}
    far = {"xyxy": [240, 30, 270, 140], "class_name": "D10", "confidence": .6}
    m = mask_from(lambda k: cv2.line(k, (60, 60), (140, 140), 1, 5))
    out = pair(img, [big, inner, side, far], [{"mask": m, "class_name": "D00", "confidence": .7}],
               seg_on_crop=lambda b: [], det_on_crop=lambda b: [])
    assert len(out) == 2                                   # big + inner + side -> one, far stays
    merged = max(out, key=lambda d: d.get("merged_count", 1))
    assert merged["merged_count"] == 3 and merged["xyxy"] == [40, 40, 220, 200]
    assert merged["class_name"] == "D00" and merged["confidence"] == .7    # from the most confident
    for d in out:
        assert inside_box(d["polygon"], d["xyxy"])


def test_damage_on_vehicle_is_dropped():
    from pairing import drop_on_objects
    truck = [100, 20, 300, 150]
    boxes = [{"xyxy": [150, 40, 200, 60]}, {"xyxy": [120, 200, 180, 260]}, {"xyxy": [90, 130, 150, 190]}]
    kept, dropped = drop_on_objects(boxes, [truck], "xyxy")
    assert dropped == 1 and boxes[0] not in kept           # on the truck body: removed
    assert boxes[1] in kept and boxes[2] in kept            # on the road / mostly below the truck: kept
