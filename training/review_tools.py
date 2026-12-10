"""Label review tools for the RoadWatch segmentation dataset (COCO folders: train/valid/test).

  load(root)                        -> list of label records (one per mask)
  sheet(records, path, cols=6)      -> contact sheet: each tile = crop with the mask outlined + id + class
  apply(root, out, decisions)       -> new dataset with decisions applied

decisions: {label_id: "keep" | "delete" | "<class short name>"}     (label_id = "split/image_id/ann_id")
Class guide (agreed with the project team):
  longitudinal  crack running along the road direction
  transverse    crack running across the road
  alligator     connected crack network (crocodile skin)
  pothole       bowl-shaped hole with depth
  other         manholes and drain covers/gratings, road patches (repairs), surface wear / ravelling
  NOT labelled  faded lane markings, shadows, stains, blur, joints between concrete slabs
"""
import json, shutil
from pathlib import Path
from collections import defaultdict
import numpy as np, cv2

SHORT = ["longitudinal", "transverse", "alligator", "pothole", "other"]
COL = [(0, 200, 255), (255, 140, 0), (40, 40, 255), (0, 0, 220), (200, 60, 200)]


def load(root):
    root = Path(root); recs = []
    for s in ("train", "valid", "test"):
        f = root / s / "_annotations.coco.json"
        if not f.exists(): continue
        g = json.load(open(f)); ims = {i["id"]: i for i in g["images"]}
        for a in g["annotations"]:
            im = ims[a["image_id"]]
            recs.append({"id": f"{s}/{a['image_id']}/{a['id']}", "split": s, "file": str(root / s / im["file_name"]),
                         "name": im["file_name"], "cls": a["category_id"], "bbox": a["bbox"], "seg": a["segmentation"],
                         "W": im["width"], "H": im["height"], "area": a.get("area", 0)})
    return recs


def _mask(r):
    m = np.zeros((r["H"], r["W"]), np.uint8)
    for p in r["seg"]:
        if len(p) >= 6: cv2.fillPoly(m, [np.round(np.array(p).reshape(-1, 2)).astype(np.int32)], 1)
    return m


def tile(r, size=260):
    img = cv2.imread(r["file"]); H, W = img.shape[:2]
    x, y, w, h = r["bbox"]; pad = int(0.6 * max(w, h)) + 20
    x0, y0, x1, y1 = max(0, int(x) - pad), max(0, int(y) - pad), min(W, int(x + w) + pad), min(H, int(y + h) + pad)
    m = _mask(r)
    ov = img.copy(); ov[m > 0] = COL[r["cls"]]
    out = cv2.addWeighted(img, 0.62, ov, 0.38, 0)
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(out, cs, -1, (255, 255, 255), max(1, int(max(W, H) / 700)))
    crop = out[y0:y1, x0:x1]
    s = size / max(crop.shape[:2]); crop = cv2.resize(crop, (max(1, int(crop.shape[1] * s)), max(1, int(crop.shape[0] * s))))
    t = np.full((size + 34, size, 3), 255, np.uint8)
    t[:crop.shape[0], :crop.shape[1]] = crop
    return t


def sheet(records, path, cols=6, size=260, start=0):
    tiles = []
    for k, r in enumerate(records):
        t = tile(r, size)
        cv2.putText(t, f"#{start + k} {SHORT[r['cls']]}", (4, size + 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA)
        cv2.putText(t, r["name"][:34], (4, size + 29), cv2.FONT_HERSHEY_SIMPLEX, 0.33, (90, 90, 90), 1, cv2.LINE_AA)
        tiles.append(cv2.copyMakeBorder(t, 2, 2, 2, 2, cv2.BORDER_CONSTANT, value=(200, 200, 200)))
    while len(tiles) % cols: tiles.append(np.full_like(tiles[0], 255))
    rows = [np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]
    cv2.imwrite(str(path), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])


def flags(r):
    """Automatic red flags for one label (shape does not fit the class, too small/large, ...)."""
    out = []; m = _mask(r); A = int(m.sum()); x, y, w, h = r["bbox"]
    frac = A / (r["W"] * r["H"])
    if A < 40: out.append("tiny")
    if frac > 0.35: out.append("huge")
    fill = A / max(1.0, w * h)
    thin = A / max(1.0, max(w, h)) if max(w, h) else 0       # mean width in px along the long side
    if r["cls"] in (0, 1) and fill > 0.5 and min(w, h) > 0.08 * max(r["W"], r["H"]): out.append("crack is a blob")
    if r["cls"] in (3, 4) and thin < 4 and max(w, h) > 60: out.append("pothole/other is a thin line")
    if r["cls"] == 0 and w > 2.5 * h and r["W"] > r["H"] * 1.2 and r["name"].startswith(("CRACK500", "CFD")) is False: out.append("longitudinal but horizontal")
    if r["cls"] == 1 and h > 2.5 * w and r["name"].startswith(("CRACK500", "CFD")) is False: out.append("transverse but vertical")
    return out


def apply(root, out, decisions):
    """Copy the dataset, applying decisions; images left with no labels are kept as no-damage photos."""
    root, out = Path(root), Path(out); shutil.rmtree(out, ignore_errors=True)
    stats = defaultdict(int)
    for s in ("train", "valid", "test"):
        f = root / s / "_annotations.coco.json"
        if not f.exists(): continue
        g = json.load(open(f)); (out / s).mkdir(parents=True)
        keep = []
        for a in g["annotations"]:
            d = decisions.get(f"{s}/{a['image_id']}/{a['id']}", "keep")
            if d == "delete": stats["deleted"] += 1; continue
            if d != "keep":
                if SHORT.index(d) != a["category_id"]: stats["reclassed"] += 1
                a = {**a, "category_id": SHORT.index(d)}
            keep.append(a)
        g["annotations"] = keep
        json.dump(g, open(out / s / "_annotations.coco.json", "w"))
        for im in g["images"]: shutil.copy(root / s / im["file_name"], out / s / im["file_name"])
    return dict(stats)
