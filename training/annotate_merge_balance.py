"""Annotate the new road photos, merge them with the tight-mask dataset, and balance the classes.

Kaggle: GPU, Internet on, Input = roadwatch-tight-relabel output (roadwatch_tight_dataset, crack_unet_r34.pth,
sam2.1_b.pt, rfdetr_tight/RFDETRSegLarge/checkpoint_best_total.pth).
    !python -u annotate_merge_balance.py

New photos (dataset branch: new_photos.zip):
  * RDD subset photos come with boxes + classes  -> each box is tightened (crack model / SAM 2) like before.
  * Photos without labels                        -> RF-DETR Seg Large (trained on the tight masks) proposes
    damage + class; cracks are re-traced by the crack model, potholes / other by SAM 2.
  * Pothole photos with nothing found are left out (listed); phone photos with nothing found are kept as
    "no damage" photos, which teach the model what a good road looks like.
New photos only go to TRAIN (their labels are machine-made). Valid and test stay exactly as before,
so test scores stay comparable and honest. Augmented copies are made for TRAIN only, aimed at equal classes.
"""
import glob, hashlib, json, os, random, shutil, subprocess, sys, time, urllib.request, csv
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np, cv2, torch

WORK, TMP = Path("/kaggle/working"), Path("/kaggle/temp"); TMP.mkdir(exist_ok=True)
RAW = "https://raw.githubusercontent.com/sarvadak12/trail_rdd/main/training/"
for f in ("relabel_lib.py", "labaug.py"):
    urllib.request.urlretrieve(RAW + f, TMP / f)
sys.path.insert(0, str(TMP))
import relabel_lib as R
import labaug as A

DET_CONF, POTHOLE_RETRY_CONF = 0.50, 0.30
TARGET_TRAIN = int(os.environ.get("TARGET_TRAIN", 2400))   # train images after augmentation (real + copies)
MAX_COPIES = 8
rng = random.Random(42)

def find(pattern):
    hits = sorted(glob.glob(pattern, recursive=True))
    assert hits, f"not found: {pattern}"
    return hits[0]

TIGHT = Path(find("/kaggle/input/**/roadwatch_tight_dataset/coco/test/_annotations.coco.json")).parent.parent
CRACK_W = find("/kaggle/input/**/crack_unet_r34.pth")
SAM_W = find("/kaggle/input/**/sam2.1_b.pt")
RF_W = find("/kaggle/input/**/RFDETRSegLarge/checkpoint_best_total.pth")
print("inputs:", TIGHT, CRACK_W, SAM_W, RF_W, flush=True)

# ---------------- 1. existing tight dataset (real photos only; old augmented copies are rebuilt) ----------------
base = {}        # stem -> (split, img_path, objs)
for s in ("train", "valid", "test"):
    g = json.load(open(TIGHT / s / "_annotations.coco.json"))
    by = defaultdict(list)
    for a in g["annotations"]: by[a["image_id"]].append(a)
    for im in g["images"]:
        if "_aug" in im["file_name"]: continue
        objs = [(a["category_id"], [np.array(p, float).reshape(-1, 2) for p in a["segmentation"] if len(p) >= 6]) for a in by[im["id"]]]
        base[Path(im["file_name"]).stem] = (s, TIGHT / s / im["file_name"], [o for o in objs if o[1]])
print("existing real photos:", Counter(v[0] for v in base.values()), flush=True)

# ---------------- 2. new photos ----------------
dl = TMP / "dl"; shutil.rmtree(dl, ignore_errors=True)
subprocess.run(["git", "clone", "-q", "--depth", "1", "-b", "dataset", "https://github.com/sarvadak12/trail_rdd.git", str(dl)], check=True)
z = TMP / "new_photos.zip"
with open(z, "wb") as f:
    for part in sorted(dl.glob("new_photos.zip.part*")): f.write(part.read_bytes())
assert hashlib.sha256(z.read_bytes()).hexdigest() == (dl / "new_photos.sha256").read_text().strip(), "download corrupt"
NEW = TMP / "new"; shutil.rmtree(NEW, ignore_errors=True); shutil.unpack_archive(z, NEW)
manifest = json.load(open(NEW / "manifest.json"))
print("new photos:", Counter(m["source"] for m in manifest), flush=True)

# ---------------- 3. models ----------------
import segmentation_models_pytorch as smp
from ultralytics import SAM
import rfdetr
dev = "cuda"
MEAN = np.array([0.485, 0.456, 0.406], np.float32); STD = np.array([0.229, 0.224, 0.225], np.float32)
net = smp.Unet("resnet34", encoder_weights=None, classes=1).to(dev)
net.load_state_dict(torch.load(CRACK_W, map_location=dev)); net.eval()

def to_tensor(img):
    x = (cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32) / 255 - MEAN) / STD
    return torch.from_numpy(x.transpose(2, 0, 1))

def crack_prob(img, x0, y0, x1, y1):
    h, w = img.shape[:2]; pad = 16
    a0, b0, a1, b1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
    crop = img[b0:b1, a0:a1]; ch, cw = crop.shape[:2]; best = np.zeros((ch, cw), np.float32)
    for s in (1.0, 2.0):
        s = min(s, 1536 / max(ch, cw)); H, W = max(32, round(ch * s)), max(32, round(cw * s))
        r = cv2.resize(crop, (W, H)); PH, PW = (32 - H % 32) % 32, (32 - W % 32) % 32
        r = cv2.copyMakeBorder(r, 0, PH, 0, PW, cv2.BORDER_REFLECT_101)
        with torch.no_grad(), torch.autocast("cuda"):
            p = net(to_tensor(r)[None].to(dev)).sigmoid()[0, 0, :H, :W].float().cpu().numpy()
        best = np.maximum(best, cv2.resize(p, (cw, ch)))
    out = np.zeros((h, w), np.float32); out[b0:b1, a0:a1] = best
    return out

sam = SAM(SAM_W)
def sam_mask(img, box):
    try:
        r = sam(img, bboxes=[box], verbose=False)[0]
        return None if r.masks is None else (r.masks.data[0].cpu().numpy() > 0.5).astype(np.uint8)
    except Exception as e:
        print("SAM failed:", e); return None

rf = rfdetr.RFDETRSegLarge(pretrain_weights=RF_W)
from PIL import Image
def rf_dets(img, conf):
    det = rf.predict(Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)), threshold=conf)
    out = []
    if getattr(det, "mask", None) is None: return out
    for i in range(len(det)):
        c = int(det.class_id[i]); c = c - 1 if c >= len(R.SHORT) else c      # tolerate a background id 0
        if 0 <= c < len(R.SHORT):
            out.append((c, float(det.confidence[i]), [int(v) for v in det.xyxy[i]], det.mask[i].astype(np.uint8)))
    return out

# ---------------- 4. annotate ----------------
def mask_to_obj(c, m):
    polys = R.mask_polys(m)
    return (c, polys) if polys else None

new_items, rows, left_out = [], [], []
t0 = time.time()
for k, m in enumerate(manifest):
    stem = Path(m["file"]).stem
    img, s = A.load_resized(NEW / "images" / m["file"])
    h, w = img.shape[:2]; side = max(h, w)
    paint = R.paint_mask(img)
    objs, how = [], []
    box_file = NEW / "box_labels" / f"{stem}.txt"
    if box_file.exists():                                   # RDD subset: known boxes + classes
        for line in open(box_file):
            v = line.split()
            if len(v) < 5: continue
            c = int(v[0]); xc, yc, bw, bh = [float(x) for x in v[1:5]]
            x0, y0, x1, y1 = (xc - bw / 2) * w, (yc - bh / 2) * h, (xc + bw / 2) * w, (yc + bh / 2) * h
            rect = [np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], float)]
            mk, method = R.tighten(img, c, rect, crack_prob, sam_mask, paint=paint)
            o = mask_to_obj(c, mk)
            if o: objs.append(o); how.append(f"{R.SHORT[c]}: box -> {method}")
        src = "your box labels"
    else:                                                   # no labels: RF-DETR proposes, then refine
        dets = rf_dets(img, DET_CONF)
        if not dets and m["source"] in ("prachi", "sarvpot"):
            dets = rf_dets(img, POTHOLE_RETRY_CONF)
        for c, conf, box, dm in dets:
            dm = cv2.resize(dm, (w, h), interpolation=cv2.INTER_NEAREST) if dm.shape != (h, w) else dm
            if dm.sum() < 20: continue
            if c in (0, 1, 2):
                mk, method = R.tighten(img, c, R.mask_polys(dm) or [np.array([[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]], float)],
                                       crack_prob, sam_mask, paint=paint)
            else:
                sm = sam_mask(img, box)
                if sm is not None:
                    sm = R.clean(sm & cv2.dilate(dm, np.ones((9, 9), np.uint8)), 20)
                mk, method = (sm, "SAM 2") if sm is not None and sm.sum() and R.iou(sm, dm) >= 0.5 else (dm, "RF-DETR mask")
            o = mask_to_obj(c, mk)
            if o: objs.append(o); how.append(f"{R.SHORT[c]} {conf:.2f}: {method}")
        src = "RF-DETR + crack model / SAM 2"
    if not objs and m["source"] in ("prachi", "sarvpot"):
        left_out.append(m["file"]); rows.append({**m, "result": "left out (pothole photo, nothing found)", "labels": 0}); continue
    new_items.append((stem, img, objs, m["source"]))
    rows.append({**m, "result": "no damage (kept as a good-road photo)" if not objs else src, "labels": len(objs), "how": " | ".join(how)})
    if k % 25 == 0: print(f"  {k + 1}/{len(manifest)} annotated ({time.time() - t0:.0f}s)", flush=True)
print("new photos used:", len(new_items), "| left out:", len(left_out), flush=True)

# ---------------- 5. splits: new photos -> train only ----------------
splits = {"train": [], "valid": [], "test": []}
for stem, (sp, path, objs) in sorted(base.items()):
    img, s = A.load_resized(path)
    splits[sp].append((stem, img, A.scale_objs(objs, s)))
for stem, img, objs, _ in new_items:
    splits["train"].append((stem, img, objs))

def class_counts(items):
    c = Counter()
    for _, _, objs in items:
        for k, _ in objs: c[k] += 1
    return c

before = class_counts(splits["train"])
print("train labels before balancing:", {R.SHORT[k]: before[k] for k in range(5)}, flush=True)

if os.environ.get("EXPORT_ONLY"):
    # Real photos only (no augmentation), sent to GitHub for checking label by label.
    OUT = WORK / "roadwatch_review_dataset"; shutil.rmtree(OUT, ignore_errors=True)
    A.write_dataset(OUT, splits, write_yolo=False)
    with open(OUT / "new_photos_report.csv", "w", newline="") as f:
        wr = csv.DictWriter(f, ["file", "source", "original", "result", "labels", "how"], extrasaction="ignore"); wr.writeheader(); wr.writerows(rows)
    zp = shutil.make_archive(str(WORK / "roadwatch_review_dataset"), "zip", OUT)
    import requests
    from kaggle_secrets import UserSecretsClient
    H = {"Authorization": "Bearer " + UserSecretsClient().get_secret("GITHUB_TOKEN"), "Accept": "application/vnd.github+json"}
    api, TAG = "https://api.github.com/repos/sarvadak12/trail_rdd", "dataset-review-v1"
    r = requests.get(f"{api}/releases/tags/{TAG}", headers=H)
    rel = r.json() if r.status_code == 200 else requests.post(f"{api}/releases", headers=H, json={"tag_name": TAG, "name": "Dataset for review (real photos, tight masks)", "target_commitish": "main", "body": "Real photos only, before augmentation. For label checking."}).json()
    for a_ in rel.get("assets", []): requests.delete(f"{api}/releases/assets/{a_['id']}", headers=H)
    with open(zp, "rb") as fh:
        u = requests.post(rel["upload_url"].split("{")[0], params={"name": "roadwatch_review_dataset.zip"}, data=fh, headers={**H, "Content-Type": "application/zip"}, timeout=1800)
    u.raise_for_status(); print("UPLOADED", u.json()["browser_download_url"], round(os.path.getsize(zp) / 1e6, 1), "MB", flush=True)
    sys.exit(0)

# ---------------- 6. class balancing with augmented copies (train only) ----------------
labels = {stem: objs for stem, _, objs in splits["train"]}
names = [stem for stem, _, objs in splits["train"] if objs]
real_train = len(splits["train"])
# Every class is raised to the same target T with augmented copies. Each copy is chosen greedily: it must help
# classes that are still below T, and is penalised for every label of a class that has already reached T.
T = int(os.environ.get("CLASS_TARGET", 0)) or max(before.values()) + 300
counts = Counter(before); plan = Counter()
while True:
    best, best_gain = None, 0.0
    for n in names:
        if plan[n] >= MAX_COPIES: continue
        ks = Counter(k for k, _ in labels[n])
        gain = sum(v for k, v in ks.items() if counts[k] < T) - 1.5 * sum(v for k, v in ks.items() if counts[k] >= T)
        gain -= 0.05 * plan[n]                    # spread copies over many photos
        if gain > best_gain: best, best_gain = n, gain
    if best is None: break
    plan[best] += 1
    for k, _ in labels[best]: counts[k] += 1
print("class target per class:", T, "| planned copies:", sum(plan.values()), flush=True)

def weather(img, r):
    """Extra Indian-road conditions on top of labaug.augment: wet road, low light, JPEG blockiness, motion blur."""
    f = img.astype(np.float32); h, w = img.shape[:2]
    if r.random() < 0.25:                                   # wet / monsoon: darker, glossier, a few streaks
        f = f * 0.8 + 15
        for _ in range(r.randint(40, 120)):
            x, y = r.randrange(w), r.randrange(h); L = r.randint(8, 25)
            cv2.line(f, (x, y), (x + r.randint(-3, 3), y + L), (200, 200, 200), 1)
    if r.random() < 0.2:                                    # dusk / night
        f = f * r.uniform(0.35, 0.6)
    if r.random() < 0.15:                                   # motion blur from a moving vehicle
        k = r.choice([5, 7, 9]); ker = np.zeros((k, k), np.float32); ker[k // 2] = 1 / k
        f = cv2.filter2D(f, -1, ker)
    out = np.clip(f, 0, 255).astype(np.uint8)
    if r.random() < 0.3:                                    # WhatsApp-style compression
        ok, enc = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, r.randint(25, 55)]); out = cv2.imdecode(enc, 1)
    return out

by_stem = {stem: (img, objs) for stem, img, objs in splits["train"]}
aug = []
for stem, n in sorted(plan.items()):
    img, objs = by_stem[stem]
    for j in range(n):
        a_img, a_objs = A.augment(img, objs, rng)
        if a_objs:
            aug.append((f"{stem}_aug{j + 1}", weather(a_img, rng), a_objs))
splits["train"] += aug
after = class_counts(splits["train"])
print("train labels after balancing:", {R.SHORT[k]: after[k] for k in range(5)}, "| images:", len(splits["train"]), flush=True)

# ---------------- 7. write dataset + reports ----------------
OUT = WORK / "roadwatch_final_dataset"; shutil.rmtree(OUT, ignore_errors=True)
A.write_dataset(OUT, splits)
with open(OUT / "class_counts.csv", "w", newline="") as f:
    wr = csv.writer(f); wr.writerow(["split", "images"] + R.SHORT)
    for sp in ("train", "valid", "test"):
        c = class_counts(splits[sp]); wr.writerow([sp, len(splits[sp])] + [c[k] for k in range(5)])
    wr.writerow(["train BEFORE balancing (real photos only)", real_train] + [before[k] for k in range(5)])
with open(OUT / "new_photos_report.csv", "w", newline="") as f:
    keys = ["file", "source", "original", "result", "labels", "how"]
    wr = csv.DictWriter(f, keys, extrasaction="ignore"); wr.writeheader(); wr.writerows(rows)
(OUT / "README.txt").write_text(
    "RoadWatch final segmentation dataset (tight masks)\n"
    f"valid/test: unchanged from roadwatch_tight_dataset (real, checked photos)\n"
    f"train: {real_train} real photos ({len(new_items)} new, machine-annotated) + {len(aug)} augmented copies for class balance\n"
    "Augmented copies exist only in train. Classes: " + ", ".join(R.TARGET) + "\n")

REV = WORK / "review_new"; shutil.rmtree(REV, ignore_errors=True); REV.mkdir()
def sheet(img, objs, title):
    left = img.copy()
    right = R.draw(img, [(c, R.poly_mask(polys, img.shape), "") for c, polys in objs], "new") if objs else img.copy()
    H = 420; sc = H / img.shape[0]
    left, right = [cv2.resize(x, (int(img.shape[1] * sc), H)) for x in (left, right)]
    bar = np.full((34, left.shape[1] * 2 + 6, 3), 255, np.uint8)
    cv2.putText(bar, title[:110], (6, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 1, cv2.LINE_AA)
    return np.vstack([bar, np.hstack([left, np.full((H, 6, 3), 255, np.uint8), right])])
picked = Counter()
for stem, img, objs, srcname in new_items:
    cls = Counter(k for k, _ in objs).most_common(1)
    key = R.SHORT[cls[0][0]] if cls else "no_damage"
    if picked[key] >= 3: continue
    picked[key] += 1
    cv2.imwrite(str(REV / f"{key}_{picked[key]}.jpg"), sheet(img, objs, f"{key} | {srcname} | {stem}"))
for f in left_out[:2]:
    img, _ = A.load_resized(NEW / "images" / f)
    cv2.imwrite(str(REV / f"left_out_{Path(f).stem}.jpg"), sheet(img, [], f"left out: {f}"))
shutil.make_archive(str(WORK / "roadwatch_final_dataset"), "zip", OUT)
print("\n==== SUMMARY ====")
print(open(OUT / "class_counts.csv").read())
print("review pictures:", sorted(p.name for p in REV.iterdir()))
print("zip MB:", round((WORK / "roadwatch_final_dataset.zip").stat().st_size / 1e6, 1), flush=True)

# one tall picture with every review sheet, 2 per row (easy to look through)
tiles = []
for p in sorted(REV.glob("*.jpg")):
    t = cv2.imread(str(p)); s = 760 / t.shape[1]; tiles.append(cv2.resize(t, (760, int(t.shape[0] * s))))
rows_ = []
for i in range(0, len(tiles), 2):
    pair = tiles[i:i + 2] + ([np.full_like(tiles[i], 255)] if i + 1 >= len(tiles) else [])
    hh = max(x.shape[0] for x in pair)
    rows_.append(np.hstack([cv2.copyMakeBorder(x, 0, hh - x.shape[0], 0, 10, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for x in pair]))
cv2.imwrite(str(WORK / "review_grid.jpg"), np.vstack(rows_), [cv2.IMWRITE_JPEG_QUALITY, 85])
print("review grid saved", flush=True)
