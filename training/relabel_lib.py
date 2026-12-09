# RoadWatch re-annotation helpers: tighten human outlines to the real damage and add damage that was missed.
# Model calls are passed in as functions, so this file runs (and is tested) without a GPU.
import json, csv, random, shutil
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np

TARGET = ["D00_longitudinal_crack", "D10_transverse_crack", "D20_alligator_crack", "D40_pothole", "D44_other_corruption"]
SHORT = ["longitudinal", "transverse", "alligator", "pothole", "other"]
COLOURS = [(0, 200, 255), (255, 140, 0), (40, 40, 255), (0, 0, 200), (200, 60, 200)]   # BGR per class


# ---------- masks and polygons ----------
def poly_mask(polys, shape):
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(m, [np.round(p).astype(np.int32) for p in polys], 1)
    return m


def mask_polys(m, min_area=8):
    """Exact outline of a mask (keeps thin cracks thin): contour points, simplified by under 1 px."""
    cs, _ = cv2.findContours(m.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < min_area or len(c) < 3:
            continue
        ap = cv2.approxPolyDP(c, 0.7, True).reshape(-1, 2).astype(float)
        if len(ap) >= 3:
            out.append(ap)
    return out


def clean(m, min_px):
    m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros_like(m)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] >= min_px:
            keep[lab == i] = 1
    return keep


def skeleton(m):
    """Morphological skeleton (centre line) of a mask, OpenCV only."""
    m = m.astype(np.uint8).copy(); sk = np.zeros_like(m)
    k = cv2.getStructuringElement(cv2.MORPH_CROSS, (3, 3))
    while m.any():
        er = cv2.erode(m, k)
        sk |= m - cv2.dilate(er, k)
        m = er
    return sk


def iou(a, b):
    u = np.logical_or(a, b).sum()
    return float(np.logical_and(a, b).sum() / u) if u else 0.0


def bbox(m):
    ys, xs = np.nonzero(m)
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1) if len(xs) else None


# ---------- road paint (lane markings) ----------
def paint_mask(img):
    """White or yellow road paint: much brighter than the road around it and not saturated (white), or yellow."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV); g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    k = max(31, (max(img.shape[:2]) // 25) | 1)
    local = cv2.medianBlur(g, min(k, 255) if min(k, 255) % 2 else min(k, 255) - 1)
    white = (g.astype(int) > local.astype(int) + 35) & (hsv[..., 1] < 60) & (hsv[..., 2] > 150)
    yellow = (hsv[..., 0] >= 12) & (hsv[..., 0] <= 35) & (hsv[..., 1] > 70) & (hsv[..., 2] > 110)
    m = (white | yellow).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return cv2.dilate(m, np.ones((5, 5), np.uint8))


# ---------- tightening one damage ----------
def tighten(img, cls, polys, crack_prob, sam_mask, official=None, paint=None):
    """Returns (mask, method). cls 0/1 cracks: only crack pixels. 2 alligator: the cracked area, closed.
    3/4 pothole/other: SAM 2 outline when it is tighter than the hand outline and agrees with it."""
    h, w = img.shape[:2]; side = max(h, w)
    pm = poly_mask(polys, img.shape)
    if pm.sum() < 10:
        return pm, "kept (too small)"
    if cls in (0, 1, 2):
        r = max(4, round(0.006 * side))
        region = cv2.dilate(pm, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
        if official is not None:
            cand, src = (official > 0) & (region > 0), "official crack mask"
        else:
            x0, y0, x1, y1 = bbox(region)
            prob = crack_prob(img, x0, y0, x1, y1)
            cand, src = (prob > 0.5) & (region > 0), "crack model"
            if paint is not None:
                cand = cand & (paint == 0)
        cand = clean(cand, max(10, int(0.01 * cand.sum())))
        if official is None and paint is not None and cls in (0, 1):
            inside = (paint & pm).astype(np.uint8)
            n_, lab_, st_, _ = cv2.connectedComponentsWithStats(inside, 8)
            biggest = st_[1:, cv2.CC_STAT_AREA].max() if n_ > 1 else 0     # one long stripe, not scattered stones
            if inside.sum() > 0.35 * pm.sum() and biggest > 0.15 * pm.sum() and cand.sum() < 0.03 * pm.sum():
                return np.zeros_like(pm), "removed (lane marking, not a crack)"
        if cls == 2:
            k = max(9, round(0.02 * side)) | 1
            area = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) & pm
            if area.sum() >= 0.08 * pm.sum():
                return area, src + " (network area)"
            return pm, "kept (no clear crack network found)"
        if cand.sum() >= max(15, 0.03 * pm.sum()):
            return cand, src
        # model found nothing reliable: thin band along the middle of the hand outline
        band = max(3, round(0.0035 * side)) | 1
        cl = cv2.dilate(skeleton(pm), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (band, band))) & pm
        if paint is not None:
            cl = cl & (paint == 0)
        return (cl, "centre line of hand outline") if cl.sum() >= 10 else (pm, "kept (too small)")
    x0, y0, x1, y1 = bbox(pm)
    sm = sam_mask(img, [x0, y0, x1, y1])
    if sm is not None:
        sm = clean(sm & cv2.dilate(pm, np.ones((5, 5), np.uint8)), 20)
        if sm.sum() and iou(sm, pm) >= 0.5 and 0.35 * pm.sum() <= sm.sum() <= 1.05 * pm.sum():
            return sm, "SAM 2 (tightened)"
    return pm, "kept (hand outline already tight)"


# ---------- finding damage that was missed ----------
def add_missed(img, objs, dets, crack_prob, sam_mask, official=None):
    """dets: [(cls, conf, [x0,y0,x1,y1])] from the detector. A detection becomes a new label only when no
    existing label covers it and a tight mask can be drawn for it."""
    h, w = img.shape[:2]; side = max(h, w)
    covered = np.zeros((h, w), np.uint8)
    for _, m, _ in objs:
        covered |= cv2.dilate(m, np.ones((9, 9), np.uint8))
    added = []
    for cls, conf, (x0, y0, x1, y1) in dets:
        x0, y0, x1, y1 = [int(round(v)) for v in (max(0, x0), max(0, y0), min(w, x1), min(h, y1))]
        if x1 - x0 < 6 or y1 - y0 < 6:
            continue
        boxm = np.zeros((h, w), np.uint8); boxm[y0:y1, x0:x1] = 1
        if (covered & boxm).sum() >= 0.3 * boxm.sum():
            continue
        if cls in (0, 1, 2):
            if official is not None:
                cand = (official > 0) & (boxm > 0)
            else:
                cand = (crack_prob(img, x0, y0, x1, y1) > 0.5) & (boxm > 0)
            cand = clean(cand, max(15, int(0.02 * cand.sum())))
            if cls == 2:
                k = max(7, round(0.012 * side)) | 1
                cand = cv2.morphologyEx(cand, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))) & boxm
                ok = cand.sum() >= 0.10 * boxm.sum()
            else:
                ok = cand.sum() >= max(25, 0.005 * boxm.sum())
        else:
            sm = sam_mask(img, [x0, y0, x1, y1])
            cand = clean(sm & boxm, 20) if sm is not None else np.zeros_like(boxm)
            ok = 0.05 * boxm.sum() <= cand.sum() <= 0.9 * boxm.sum()
        if ok:
            added.append((cls, cand.astype(np.uint8), f"added (detector {conf:.2f})"))
            covered |= cv2.dilate(cand.astype(np.uint8), np.ones((9, 9), np.uint8))
    return added


def official_leftovers(official, objs, side):
    """Crack pixels in the official mask that no label covers. A piece near a crack label (within 10% of the
    photo size) is joined to that label; pieces far from every label become one new label per class.
    Returns (objs with pieces joined, added labels)."""
    objs = [list(o) for o in objs]
    covered = np.zeros_like(official)
    for _, m, _ in objs:
        covered |= cv2.dilate(m, np.ones((9, 9), np.uint8))
    rest = clean((official > 0) & (covered == 0), max(40, round(0.06 * side)))
    crack = [i for i, o in enumerate(objs) if o[0] in (0, 1, 2) and o[1].any()]
    if not rest.any() or not crack:
        return [tuple(o) for o in objs], []
    dist = {i: cv2.distanceTransform((1 - objs[i][1]).astype(np.uint8), cv2.DIST_L2, 3) for i in crack}
    n, lab = cv2.connectedComponents(rest, connectivity=8)
    far = defaultdict(lambda: np.zeros_like(official))
    for j in range(1, n):
        comp = (lab == j)
        d = {i: float(dist[i][comp].min()) for i in crack}
        i = min(d, key=d.get)
        if d[i] <= 0.10 * side:
            objs[i][1] = (objs[i][1] | comp).astype(np.uint8)
            if "joined" not in objs[i][2]:
                objs[i][2] += " + joined official pieces"
        else:
            far[objs[i][0]] |= comp.astype(np.uint8)
    return [tuple(o) for o in objs], [(c, m, "added (official crack mask)") for c, m in far.items()]


# ---------- pictures for review ----------
def draw(img, objs, mode):
    """mode 'old': hand outlines in yellow. 'new': tight masks filled in class colour, outlined."""
    out = img.copy(); ov = img.copy()
    t = max(1, round(max(img.shape[:2]) / 500))
    for c, m, how in objs:
        if mode == "old":
            for p in mask_polys(m, 1):
                cv2.polylines(out, [p.astype(np.int32)], True, (0, 255, 255), t)
        else:
            ov[m > 0] = COLOURS[c]
    if mode == "new":
        out = cv2.addWeighted(img, 0.45, ov, 0.55, 0)
        for c, m, how in objs:
            for p in mask_polys(m, 1):
                cv2.polylines(out, [p.astype(np.int32)], True, (255, 255, 255) if how.startswith("added") else COLOURS[c], max(1, t - 1))
    return out


def review_pair(img, old_objs, new_objs, title):
    h, w = img.shape[:2]; s = 760 / w
    a = cv2.resize(draw(img, old_objs, "old"), None, fx=s, fy=s)
    b = cv2.resize(draw(img, new_objs, "new"), None, fx=s, fy=s)
    bar = np.full((44, a.shape[1] * 2 + 12, 3), 255, np.uint8)
    cv2.putText(bar, "BEFORE: your outline (yellow)", (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (40, 40, 40), 2)
    cv2.putText(bar, "AFTER: tight mask" + ("  (white edge = added)" if any(o[2].startswith("added") for o in new_objs) else ""),
                (a.shape[1] + 22, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.75, (40, 40, 40), 2)
    body = np.hstack([a, np.full((a.shape[0], 12, 3), 255, np.uint8), b])
    foot = np.full((40, body.shape[1], 3), 255, np.uint8)
    cv2.putText(foot, title[:110], (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.62, (60, 60, 60), 1)
    return np.vstack([bar, body, foot])
