"""Train YOLO26-seg on the RoadWatch tight-mask dataset and score it exactly like the RF-DETR model.

Kaggle: GPU T4 x2, Internet on, Input = roadwatch-tight-relabel output (has roadwatch_tight_dataset/).
    !python -u yolo26_tight_train.py
Same test split (109 photos), same pycocotools scorer, confidence thresholds picked on VALID only,
then a side-by-side table against the published RF-DETR results (release rfdetr-model-v1).
"""
import contextlib, glob, io, json, os, shutil, time, urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np, cv2, torch
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval
from pycocotools import mask as mu
from ultralytics import YOLO

BASE = os.environ.get("YOLO_BASE", "yolo26m-seg.pt")
EPOCHS, PATIENCE, IMGSZ, HOURS = int(os.environ.get("EPOCHS", 200)), 40, int(os.environ.get("IMGSZ", 768)), float(os.environ.get("HOURS", 2.5))
SHORT = ["longitudinal", "transverse", "alligator", "pothole", "other"]
WORK = Path("/kaggle/working"); OUT = WORK / "yolo26_tight"; OUT.mkdir(exist_ok=True)

src = sorted(glob.glob("/kaggle/working/roadwatch_tight_dataset/yolo/data.yaml") +
             glob.glob("/kaggle/input/**/roadwatch_tight_dataset/yolo/data.yaml", recursive=True))
assert src, "roadwatch_tight_dataset not found"
SRC = Path(src[0]).parent.parent
DS = Path("/kaggle/temp/tight"); shutil.rmtree(DS, ignore_errors=True); shutil.copytree(SRC, DS)   # writable copy (label caches)
YAML = DS / "yolo" / "data.yaml"
YAML.write_text(f"path: {DS / 'yolo'}\n" + "".join(l for l in open(SRC / "yolo" / "data.yaml") if not l.startswith("path:")))
COCO_DIR = DS / "coco"
print("dataset:", SRC, "| GPUs:", torch.cuda.device_count(), flush=True)

# ---------------- train ----------------
aug = dict(degrees=5, fliplr=0.5, flipud=0.0, scale=0.5, translate=0.1, mosaic=1.0, mixup=0.0, copy_paste=0.3,
           hsv_h=0.015, hsv_s=0.5, hsv_v=0.4, close_mosaic=20)
kw = dict(data=str(YAML), epochs=EPOCHS, patience=PATIENCE, time=HOURS, imgsz=IMGSZ, batch=16, cos_lr=True,
          optimizer="AdamW", lr0=0.001, weight_decay=0.0005, seed=42, plots=True, overlap_mask=False, mask_ratio=2,
          project=str(OUT), name="train", exist_ok=True, **aug)
t0 = time.time()
try:
    YOLO(BASE).train(device=[0, 1] if torch.cuda.device_count() > 1 else 0, **kw)
except Exception as e:
    print("2-GPU training failed, retrying on one GPU:", repr(e)[:300], flush=True)
    kw["batch"] = 8; YOLO(BASE).train(device=0, **kw)
print(f"YOLO26-seg training took {(time.time() - t0) / 3600:.2f} h", flush=True)
W = OUT / "train" / "weights" / "best.pt"; shutil.copy(W, OUT / "yolo26_seg_tight_best.pt")


# ---------------- predict (masks at full image resolution) ----------------
def load_gt(split):
    g = json.load(open(COCO_DIR / split / "_annotations.coco.json"))
    for im in g["images"]: im["path"] = str(COCO_DIR / split / im["file_name"])
    return g


model = YOLO(str(W))
def predict(gt):
    out, t = [], 0.0
    for im in gt["images"]:
        s = time.time()
        r = model.predict(im["path"], conf=0.01, imgsz=IMGSZ, max_det=100, retina_masks=True, verbose=False)[0]
        t += time.time() - s
        if r.masks is None: continue
        masks = r.masks.data.cpu().numpy().astype(np.uint8)
        for i in range(len(r.boxes)):
            m = masks[i]
            if m.shape != (im["height"], im["width"]): m = cv2.resize(m, (im["width"], im["height"]), interpolation=cv2.INTER_NEAREST)
            rle = mu.encode(np.asfortranarray(m)); rle["counts"] = rle["counts"].decode()
            x0, y0, x1, y1 = r.boxes.xyxy[i].tolist()
            out.append({"image_id": im["id"], "category_id": int(r.boxes.cls[i]), "bbox": [x0, y0, x1 - x0, y1 - y0],
                        "score": float(r.boxes.conf[i]), "segmentation": rle})
    return out, 1000 * t / max(len(gt["images"]), 1)


GT = {s: load_gt(s) for s in ("valid", "test")}
RAW = {s: predict(GT[s]) for s in GT}; PREDS = {s: RAW[s][0] for s in RAW}


# ---------------- score (identical to rfdetr_tight_train.py) ----------------
def coco_eval(preds, iou_type, gt):
    key = "segmentation" if iou_type == "bbox" else "bbox"
    dets = [{k: v for k, v in d.items() if k != key} for d in preds]
    if not dets: return None
    with contextlib.redirect_stdout(io.StringIO()):
        cg = COCO(); cg.dataset = json.loads(json.dumps({k: gt[k] for k in ("images", "annotations", "categories")})); cg.createIndex()
        E = COCOeval(cg, cg.loadRes(dets), iou_type); E.evaluate(); E.accumulate(); E.summarize()
    return E


def per_class_ap50(E):
    p, out = E.eval["precision"], {}
    for k in range(len(SHORT)):
        v = p[0, :, k, 0, -1]; v = v[v > -1]; out[SHORT[k]] = round(float(v.mean()), 4) if v.size else None
    return out


def gt_rles(gt):
    out, ims = defaultdict(list), {im["id"]: im for im in gt["images"]}
    for a in gt["annotations"]:
        im = ims[a["image_id"]]
        out[(a["image_id"], a["category_id"])].append(mu.merge(mu.frPyObjects(a["segmentation"], im["height"], im["width"])))
    return out


def prf(preds, gt, rles, conf, thr=0.5):
    used, tp, fp = set(), 0, 0
    for d in sorted((d for d in preds if d["score"] >= conf), key=lambda d: -d["score"]):
        key = (d["image_id"], d["category_id"]); g = rles.get(key, []); best, bj = thr, None
        if g:
            for j, v in enumerate(mu.iou([d["segmentation"]], g, [0] * len(g))[0]):
                if (key, j) not in used and v >= best: best, bj = v, j
        if bj is None: fp += 1
        else: tp += 1; used.add((key, bj))
    P, R = tp / max(tp + fp, 1), tp / max(len(gt["annotations"]), 1)
    return round(P, 4), round(R, 4), round(2 * P * R / max(P + R, 1e-9), 4)


def boot_ci(preds, gt, B=300):
    by_d, by_a = defaultdict(list), defaultdict(list)
    for d in preds: by_d[d["image_id"]].append(d)
    for a in gt["annotations"]: by_a[a["image_id"]].append(a)
    imd = {im["id"]: im for im in gt["images"]}; keys = list(imd); rng = np.random.default_rng(0); vals = []
    for _ in range(B):
        images, anns, dets = [], [], []
        for new, old in enumerate(rng.choice(keys, len(keys), replace=True)):
            images.append({**imd[old], "id": new})
            anns += [{**a, "id": len(anns) + j + 1, "image_id": new} for j, a in enumerate(by_a[old])]
            dets += [{**d, "image_id": new} for d in by_d[old]]
        E = coco_eval(dets, "segm", {"images": images, "annotations": anns, "categories": gt["categories"]})
        vals.append(E.stats[1] if E else 0)
    return [round(float(np.percentile(vals, 2.5)), 4), round(float(np.percentile(vals, 97.5)), 4)]


RLE = {s: gt_rles(GT[s]) for s in GT}
grid = [round(x, 2) for x in np.arange(0.05, 0.96, 0.05)]
vcurve = [(c, *prf(PREDS["valid"], GT["valid"], RLE["valid"], c)) for c in grid]
best_f1 = max(vcurve, key=lambda r: r[3])[0]
hp = [r for r in vcurve if r[1] >= 0.80 and r[2] > 0]
high_p = min(hp, key=lambda r: r[0])[0] if hp else max(vcurve, key=lambda r: (r[1], r[2]))[0]
print("valid threshold sweep (conf, P, R, F1):", *vcurve, sep="\n  ", flush=True)

Eb, Em = coco_eval(PREDS["test"], "bbox", GT["test"]), coco_eval(PREDS["test"], "segm", GT["test"])
res = {"model": BASE.replace(".pt", ""), "trained_on": "roadwatch_tight_dataset (tight masks)", "imgsz": IMGSZ,
       "test_images": len(GT["test"]["images"]), "test_objects": len(GT["test"]["annotations"]),
       "mask_mAP50": round(Em.stats[1], 4), "mask_mAP50_95": round(Em.stats[0], 4),
       "mask_mAP50_95%CI": boot_ci(PREDS["test"], GT["test"]),
       "box_mAP50": round(Eb.stats[1], 4), "box_mAP50_95": round(Eb.stats[0], 4),
       "mask_AP50_per_class": per_class_ap50(Em), "ms_per_image": round(RAW["test"][1], 1),
       "params_M": round(sum(p.numel() for p in model.model.parameters()) / 1e6, 1)}
for tag, c in (("at_0.25", 0.25), ("at_best_F1_conf", best_f1), ("at_high_precision_conf", high_p)):
    P, R, F = prf(PREDS["test"], GT["test"], RLE["test"], c)
    res[tag] = {"conf": c, "precision": P, "recall": R, "F1": F}
json.dump(res, open(OUT / "test_results.json", "w"), indent=1)
print("\n==== YOLO26-seg TEST RESULTS ====\n" + json.dumps(res, indent=1), flush=True)

# ---------------- side by side with RF-DETR ----------------
try:
    rf = json.load(urllib.request.urlopen("https://github.com/sarvadak12/trail_rdd/releases/download/rfdetr-model-v1/test_results.json"))
    rows = []
    for name, r in (("RF-DETR Seg Large", rf), ("YOLO26m-seg", res)):
        rows.append({"model": name, "mask_mAP50": r["mask_mAP50"], "mask_mAP50_CI95": r["mask_mAP50_95%CI"],
                     "mask_mAP50_95": r["mask_mAP50_95"], "box_mAP50": r["box_mAP50"],
                     "P@bestF1": r["at_best_F1_conf"]["precision"], "R@bestF1": r["at_best_F1_conf"]["recall"],
                     "F1": r["at_best_F1_conf"]["F1"], "P@highP": r["at_high_precision_conf"]["precision"],
                     "R@highP": r["at_high_precision_conf"]["recall"], "ms_per_image": r["ms_per_image"],
                     **{f"AP50_{k}": v for k, v in r["mask_AP50_per_class"].items()}})
    import pandas as pd
    pd.DataFrame(rows).to_csv(OUT / "comparison_rfdetr_vs_yolo26.csv", index=False)
    print("\n==== COMPARISON (same 109 test photos, tight masks) ====\n" + pd.DataFrame(rows).T.to_string(), flush=True)
except Exception as e:
    print("comparison skipped:", e)

# example overlays: ground truth | YOLO26 prediction at the best-F1 threshold
pal = [(0, 200, 255), (255, 140, 0), (0, 120, 255), (0, 0, 230), (200, 60, 200)]
gt = GT["test"]; by_img = defaultdict(list)
for a in gt["annotations"]: by_img[a["image_id"]].append(a)
rows = []
for c in range(len(SHORT)):
    for im in [im for im in gt["images"] if any(a["category_id"] == c for a in by_img[im["id"]])][:2]:
        img = cv2.imread(im["path"]); tiles = []
        for truth in (True, False):
            ov = img.copy()
            items = ([(mu.decode(mu.merge(mu.frPyObjects(a["segmentation"], im["height"], im["width"]))), a["category_id"]) for a in by_img[im["id"]]]
                     if truth else [(mu.decode(d["segmentation"]), d["category_id"]) for d in PREDS["test"] if d["image_id"] == im["id"] and d["score"] >= best_f1])
            for m, k in items: ov[m > 0] = pal[k]
            tiles.append(cv2.resize(cv2.addWeighted(img, 0.55, ov, 0.45, 0), (420, int(420 * im["height"] / im["width"]))))
        h = max(t.shape[0] for t in tiles)
        rows.append(np.hstack([cv2.copyMakeBorder(t, 0, h - t.shape[0], 0, 6, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for t in tiles]))
if rows:
    Wd = max(r.shape[1] for r in rows)
    cv2.imwrite(str(OUT / "test_examples_truth_vs_yolo26.jpg"),
                np.vstack([cv2.copyMakeBorder(r, 0, 6, 0, Wd - r.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255)) for r in rows]))
for f in ("results.png", "results.csv", "MaskPR_curve.png", "confusion_matrix_normalized.png"):
    if (OUT / "train" / f).exists(): shutil.copy(OUT / "train" / f, OUT / f)
print("DONE. Files:", sorted(p.name for p in OUT.iterdir() if p.is_file()), flush=True)
