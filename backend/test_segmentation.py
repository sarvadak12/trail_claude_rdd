"""Tests for combining detection boxes with segmentation outlines. Run: python -m pytest -q"""

from segmentation import attach, iou, polygon_area, simplify


def square(x0, y0, x1, y1):
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def test_polygon_area():
    assert abs(polygon_area(square(0, 0, 0.5, 0.5)) - 0.25) < 1e-9
    assert polygon_area([[0, 0], [1, 1]]) == 0.0


def test_simplify_caps_points():
    ring = [[i / 500, (i % 7) / 10] for i in range(500)]
    out = simplify(ring, max_points=80)
    assert len(out) == 80 and all(len(p) == 2 for p in out)


def test_iou():
    assert iou([0, 0, 1, 1], [0, 0, 1, 1]) == 1.0
    assert iou([0, 0, 0.5, 0.5], [0.5, 0.5, 1, 1]) == 0.0


def test_attach_matches_by_overlap_and_type():
    dets = [
        {"bbox": [0.25, 0.25, 0.3, 0.3], "class_name": "D40_pothole"},
        {"bbox": [0.75, 0.75, 0.2, 0.2], "class_name": "D00_longitudinal_crack"},
    ]
    segs = [
        {"polygon": square(0.66, 0.66, 0.84, 0.84), "class_name": "longitudinal_crack", "confidence": 0.7},
        {"polygon": square(0.11, 0.11, 0.39, 0.39), "class_name": "pothole", "confidence": 0.8},
        {"polygon": square(0.45, 0.02, 0.55, 0.08), "class_name": "pothole", "confidence": 0.5},  # matches nothing
    ]
    left = attach(dets, segs)
    assert dets[0]["polygon"] == segs[1]["polygon"]
    assert dets[1]["polygon"] == segs[0]["polygon"]
    assert left == [segs[2]]


def test_attach_ignores_weak_overlap():
    dets = [{"bbox": [0.2, 0.2, 0.2, 0.2], "class_name": "pothole"}]
    segs = [{"polygon": square(0.28, 0.28, 0.6, 0.6), "class_name": "pothole", "confidence": 0.9}]
    left = attach(dets, segs)
    assert "polygon" not in dets[0] and left == segs


def test_rfdetr_mask_to_polygon_takes_largest_region():
    import numpy as np
    from rfdetr_seg import mask_to_polygon
    m = np.zeros((100, 200), bool)
    m[20:60, 50:150] = True   # main defect
    m[80:85, 0:5] = True      # speck
    poly = mask_to_polygon(m)
    assert abs(polygon_area(poly) - 0.193) < 0.01
    assert mask_to_polygon(np.zeros((10, 10), bool)) == []
