"""Unit tests for the RCI-v3 scoring. Run:  cd backend && python -m pytest -q"""

from scoring import assess, detection_severity, size_bucket


def det(name, area, conf=1.0):
    return {"class_name": name, "affected_area_ratio": area, "confidence": conf}


def test_clean_road_is_100():
    r = assess([])
    assert r["quality_score"] == 100.0
    assert r["quality_category"] == "Good"


def test_size_buckets():
    assert size_bucket(0.003)[0] == "small"
    assert size_bucket(0.01)[0] == "medium"
    assert size_bucket(0.05)[0] == "large"


def test_severity_ignores_confidence_and_uses_size():
    assert detection_severity("pothole", 0.20) == "high"
    assert detection_severity("pothole", 0.003) == "medium"
    assert detection_severity("longitudinal_crack", 0.003) == "low"
    # same defect, different confidence -> same severity
    a = assess([det("alligator_crack", 0.10, 0.3)])["severities"][0]
    b = assess([det("alligator_crack", 0.10, 0.9)])["severities"][0]
    assert a == b == "high"


def test_big_pothole_worse_than_small_crack():
    big = assess([det("pothole", 0.15, 0.8)])["quality_score"]
    small = assess([det("longitudinal_crack", 0.01, 0.8)])["quality_score"]
    assert big < small


def test_area_matters():
    small = assess([det("pothole", 0.01)])["quality_score"]
    large = assess([det("pothole", 0.20)])["quality_score"]
    assert large < small


def test_diminishing_returns_many_tiny_cracks():
    # 20 tiny low-confidence cracks must not be worse than one big certain pothole
    tiny = assess([det("longitudinal_crack", 0.005, 0.3)] * 20)["quality_score"]
    pothole = assess([det("pothole", 0.20, 0.9)])["quality_score"]
    assert tiny > pothole


def test_score_bounds_and_monotonic():
    prev = 100.0
    dets = []
    for _ in range(15):
        dets.append(det("pothole", 0.2, 1.0))
        s = assess(dets)["quality_score"]
        assert 0.0 <= s <= prev
        prev = s


def test_reference_examples():
    # Documented in README so examiners can check the arithmetic by hand.
    # one large pothole (3 % of photo, 80 % sure): 40 x 1.0 x 1.0 x (0.6 + 0.4 x 0.8) = 36.8,
    # coverage 3 % -> 35 x 0.03 / 0.20 = 5.25  ->  100 - 42.05 = 57.9 (Poor)
    assert assess([det("pothole", 0.03, 0.8)])["quality_score"] == 57.9
    assert assess([det("pothole", 0.03, 0.8)])["quality_category"] == "Poor"
    assert assess([det("longitudinal_crack", 0.003, 0.5)])["quality_category"] == "Good"


def test_stricter_rules():
    # a medium-severity defect can never leave the road "Good"
    r = assess([det("longitudinal_crack", 0.01, 0.6)])
    assert r["quality_score"] <= 79 and r["quality_category"] != "Good"
    # a high-severity defect caps the road at Poor
    r = assess([det("pothole", 0.01, 0.3)])
    assert r["quality_score"] <= 59
    # lots of the photo damaged (union of masks) costs extra points
    sq = lambda x, y, s: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]]
    wide = assess([dict(det("other_corruption", 0.004, 0.5), polygon=sq(0.1, 0.1, 0.45))])
    assert wide["coverage"] > 0.19 and wide["coverage_deduct"] > 30


def test_model_class_names_with_codes():
    # best.pt reports classes as D00_/D10_/D20_/D40_/D44_ names
    from scoring import canonical, type_weight
    assert canonical("D40_pothole") == "pothole"
    assert canonical("D00_longitudinal_crack") == "longitudinal_crack"
    assert type_weight("D40_pothole") == 1.0
    assert type_weight("D20_alligator_crack") == 0.8
    assert type_weight("D44_other_corruption") == 0.3
    coded = assess([det("D40_pothole", 0.15, 0.8)])
    plain = assess([det("pothole", 0.15, 0.8)])
    assert coded["quality_score"] == plain["quality_score"]
    assert coded["breakdown"][0]["damage_type"] == "pothole"
