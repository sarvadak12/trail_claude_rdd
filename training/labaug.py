# RoadWatch: dataset building helpers (COCO polygons, split, class balancing, polygon-aware augmentation).
# Used by training/roadwatch_label_augment.ipynb; kept dependency-light (numpy, opencv, Pillow).
import json, math, random, re, shutil
from collections import Counter, defaultdict
from pathlib import Path

import cv2
import numpy as np

TARGET = ["D00_longitudinal_crack", "D10_transverse_crack", "D20_alligator_crack", "D40_pothole", "D44_other_corruption"]
SHORT = ["longitudinal", "transverse", "alligator", "pothole", "other"]
IMG_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
MAX_SIDE = 1280          # every output image is resized so its longer side is at most this
MIN_AREA = 30            # px: outline pieces smaller than this after augmentation are dropped


def map_class(name):
    n = re.sub(r"[^a-z0-9]+", " ", str(name).lower()).strip()
    if n.startswith("d00") or "longitudinal" in n: return 0
    if n.startswith("d10") or "transverse" in n or "lateral" in n: return 1
    if n.startswith("d20") or "alligator" in n or "crocodile" in n: return 2
    if n.startswith("d40") or "pothole" in n: return 3
    if n.startswith("d44") or "corruption" in n or "other" in n: return 4
    return None


def load_coco_folder(json_files, image_index):
    """Manual labels: {file_name: [(cls, [poly, ...]), ...]} with polygons in pixels of the original image."""
    out = {}
    for jf in json_files:
        d = json.load(open(jf))
        cats = {c["id"]: c["name"] for c in d["categories"]}
        by_img = defaultdict(list)
        for a in d["annotations"]:
            by_img[a["image_id"]].append(a)
        for im in d["images"]:
            name = Path(im["file_name"]).name
            if name not in image_index:
                continue
            objs = []
            for a in by_img.get(im["id"], []):
                c = map_class(cats.get(a["category_id"], ""))
                seg = a.get("segmentation")
                if c is None or not (isinstance(seg, list) and seg and isinstance(seg[0], list)):
                    continue
                polys = [np.array(p, float).reshape(-1, 2) for p in seg if len(p) >= 6]
                if polys:
                    objs.append((c, polys))
            if objs:
                out.setdefault(name, []).extend(objs)
    return out


def split_images(names, labels, fractions=(0.70, 0.15, 0.15), seed=42):
    """Split so each class is spread over train/valid/test (rarest class of each image decides its stratum)."""
    rng = random.Random(seed)
    freq = Counter(c for n in names for c, _ in labels[n])
    strata = defaultdict(list)
    for n in sorted(names):
        cls = {c for c, _ in labels[n]}
        strata[min(cls, key=lambda c: freq[c])].append(n)
    split = {}
    for c, group in strata.items():
        rng.shuffle(group)
        k1 = round(len(group) * fractions[0]); k2 = k1 + round(len(group) * fractions[1])
        for i, n in enumerate(group):
            split[n] = "train" if i < k1 else "valid" if i < k2 else "test"
    return split


def count(labels, names):
    c = Counter()
    for n in names:
        for cls, _ in labels[n]:
            c[cls] += 1
    return c


def balance_plan(labels, train_names, max_copies=4, target=None):
    """Extra augmented copies per training image so rare classes catch up with the most common one.
    Greedy: for the rarest class, copy the images where it makes up the largest share, until it
    reaches the target or the images run out of copies. Returns ({name: copies}, target)."""
    counts = count(labels, train_names)
    target = target or max(counts.values())
    copies = Counter()
    for _ in range(3):                       # a few passes: copying one class's images also raises others
        for c in sorted(range(len(TARGET)), key=lambda k: counts[k]):
            if counts[c] >= target:
                continue
            pool = [n for n in train_names if any(k == c for k, _ in labels[n])]
            pool.sort(key=lambda n: -sum(1 for k, _ in labels[n] if k == c) / len(labels[n]))
            progress = True
            while counts[c] < target and progress:
                progress = False
                for n in pool:
                    if copies[n] >= max_copies:
                        continue
                    copies[n] += 1
                    for k, _ in labels[n]:
                        counts[k] += 1
                    progress = True
                    if counts[c] >= target:
                        break
    return dict(copies), target


# ---------- image + polygon transforms ----------

def load_resized(path):
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"cannot read {path}")
    h, w = img.shape[:2]
    s = min(1.0, MAX_SIDE / max(h, w))
    if s < 1:
        img = cv2.resize(img, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
    return img, s


def scale_objs(objs, s):
    return [(c, [p * s for p in polys]) for c, polys in objs]


def _masks(objs, shape):
    out = []
    for c, polys in objs:
        m = np.zeros(shape[:2], np.uint8)
        cv2.fillPoly(m, [np.round(p).astype(np.int32) for p in polys], 1)
        out.append((c, m))
    return out


def _polys_from_mask(m):
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    polys = []
    for ct in cs:
        if cv2.contourArea(ct) < MIN_AREA or len(ct) < 3:
            continue
        eps = 0.0015 * cv2.arcLength(ct, True)
        ap = cv2.approxPolyDP(ct, eps, True).reshape(-1, 2).astype(float)
        if len(ap) >= 3:
            polys.append(ap)
    return polys


def augment(img, objs, rng):
    """Random geometric + photometric change. Geometry is applied to each damage mask, then outlines are re-traced."""
    h, w = img.shape[:2]
    masks = _masks(objs, img.shape)
    if rng.random() < 0.5:                                   # horizontal flip (roads look the same mirrored)
        img = img[:, ::-1].copy(); masks = [(c, m[:, ::-1].copy()) for c, m in masks]
    ang, sc = rng.uniform(-12, 12), rng.uniform(0.85, 1.2)   # small rotation / zoom / shift
    M = cv2.getRotationMatrix2D((w / 2, h / 2), ang, sc)
    M[:, 2] += (rng.uniform(-0.06, 0.06) * w, rng.uniform(-0.06, 0.06) * h)
    img = cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    masks = [(c, cv2.warpAffine(m, M, (w, h), flags=cv2.INTER_NEAREST, borderValue=0)) for c, m in masks]
    # photometric: light, colour, haze, blur, sensor noise, a shadow
    f = img.astype(np.float32)
    f = f * rng.uniform(0.75, 1.25) + rng.uniform(-25, 25)
    hsv = cv2.cvtColor(np.clip(f, 0, 255).astype(np.uint8), cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[..., 0] = (hsv[..., 0] + rng.uniform(-8, 8)) % 180
    hsv[..., 1] *= rng.uniform(0.7, 1.3)
    f = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR).astype(np.float32)
    g = rng.uniform(0.8, 1.25); f = 255.0 * (np.clip(f, 0, 255) / 255.0) ** g
    if rng.random() < 0.3:                                   # cast shadow across part of the road
        pts = np.array([[rng.uniform(0, w), 0], [rng.uniform(0, w), h], [rng.uniform(0, w), h], [rng.uniform(0, w), 0]], np.int32)
        sh = np.zeros((h, w), np.uint8); cv2.fillPoly(sh, [pts], 1)
        f[sh == 1] *= rng.uniform(0.55, 0.85)
    if rng.random() < 0.25:
        k = rng.choice([3, 5]); f = cv2.GaussianBlur(f, (k, k), 0)
    if rng.random() < 0.25:
        f = f + np.random.default_rng(rng.randrange(1 << 30)).normal(0, rng.uniform(3, 9), f.shape)
    img = np.clip(f, 0, 255).astype(np.uint8)
    new = []
    for c, m in masks:
        polys = _polys_from_mask(m)
        if polys:
            new.append((c, polys))
    return img, new


# ---------- writers ----------

def write_dataset(out_dir, entries, write_yolo=True):
    """entries: {split: [(file_stem, img_bgr, objs)]}. Writes COCO folders (RF-DETR layout) and YOLO-seg."""
    out = Path(out_dir)
    for split, items in entries.items():
        cdir = out / "coco" / split; cdir.mkdir(parents=True, exist_ok=True)
        ydir_i = out / "yolo" / "images" / split; ydir_l = out / "yolo" / "labels" / split
        if write_yolo:
            ydir_i.mkdir(parents=True, exist_ok=True); ydir_l.mkdir(parents=True, exist_ok=True)
        images, anns = [], []
        for k, (stem, img, objs) in enumerate(items):
            h, w = img.shape[:2]
            fn = f"{stem}.jpg"
            cv2.imwrite(str(cdir / fn), img, [cv2.IMWRITE_JPEG_QUALITY, 92])
            images.append({"id": k, "file_name": fn, "width": w, "height": h})
            lines = []
            for c, polys in objs:
                allp = np.concatenate(polys)
                x0, y0 = allp.min(0); x1, y1 = allp.max(0)
                area = float(sum(cv2.contourArea(p.astype(np.float32)) for p in polys))
                anns.append({"id": len(anns) + 1, "image_id": k, "category_id": c,
                             "segmentation": [[round(float(v), 1) for v in p.reshape(-1)] for p in polys],
                             "bbox": [round(float(x0), 1), round(float(y0), 1), round(float(x1 - x0), 1), round(float(y1 - y0), 1)],
                             "area": round(area, 1), "iscrowd": 0})
                for p in polys:
                    lines.append(f"{c} " + " ".join(f"{x / w:.5f} {y / h:.5f}" for x, y in p))
            if write_yolo:
                shutil.copyfile(cdir / fn, ydir_i / fn)
                (ydir_l / f"{stem}.txt").write_text("\n".join(lines) + ("\n" if lines else ""))
        (cdir / "_annotations.coco.json").write_text(json.dumps(
            {"images": images, "annotations": anns, "categories": [{"id": i, "name": n} for i, n in enumerate(TARGET)]}))
    if write_yolo:
        (out / "yolo" / "data.yaml").write_text(
            f"path: {out / 'yolo'}\ntrain: images/train\nval: images/valid\ntest: images/test\n"
            + "names:\n" + "".join(f"  {i}: {n}\n" for i, n in enumerate(TARGET)))
