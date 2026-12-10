"""Train RF-DETR Seg on the RoadWatch tight-mask dataset and score it on the untouched test split.

Run inside the Kaggle session that built the dataset:
    !python -u rfdetr_tight_train.py 2>&1 | tee /kaggle/working/rfdetr_tight/train.log

Model: RF-DETR Seg Large if this rfdetr version has it (and it fits in GPU memory), else Medium.
Precision: the confidence threshold is picked on the VALID split (best F1, and the lowest threshold
that reaches precision >= 0.80), then applied unchanged to TEST, so the test numbers stay honest.
"""
import contextlib, glob, io, json, os, shutil, sys, time, traceback
from collections import defaultdict
from pathlib import Path

import numpy as np
import cv2
from PIL import Image

EPOCHS, PATIENCE, LR = int(os.environ.get("EPOCHS", 100)), 20, 1e-4
WORK = Path("/kaggle/working")
OUT = WORK / "rfdetr_tight"; OUT.mkdir(exist_ok=True)
COCO_DIR = Path(os.environ.get("COCO_DIR", WORK / "roadwatch_tight_dataset" / "coco"))
if not (COCO_DIR / "test" / "_annotations.coco.json").exists():   # e.g. the dataset attached as a Kaggle input
    _h = sorted(glob.glob("/kaggle/input/**/roadwatch_tight_dataset/coco/test/_annotations.coco.json", recursive=True))
    if _h: COCO_DIR = Path(_h[0]).parent.parent
SHORT = ["longitudinal", "transverse", "alligator", "pothole", "other"]
assert (COCO_DIR / "test" / "_annotations.coco.json").exists(), f"dataset not found at {COCO_DIR}"

import torch, rfdetr
from pycocotools.coco import COCO
from pycocotools.cocoeval import COCOeval
from pycocotools import mask as mu

print("rfdetr", getattr(rfdetr, "__version__", "?"), "| GPU:", torch.cuda.get_device_name(0),
      round(torch.cuda.get_device_properties(0).total_memory / 1e9, 1), "GB", flush=True)
for s in ("train", "valid", "test"):
    g = json.load(open(COCO_DIR / s / "_annotations.coco.json"))
    print(s, len(g["images"]), "images", len(g["annotations"]), "objects", flush=True)


def best_ckpt(folder):
    for pat in ("checkpoint_best_total.pth", "checkpoint_best_ema.pth", "checkpoint_best_regular.pth", "checkpoint*.pth"):
        hits = sorted(Path(folder).glob(pat))
        if hits: return str(hits[-1])
    raise FileNotFoundError(folder)


def early_stop_kw():
    try:
        from rfdetr.config import TrainConfig
        if "early_stopping" in getattr(TrainConfig, "model_fields", {}):
            return dict(early_stopping=True, early_stopping_patience=PATIENCE)
    except Exception:
        pass
    return {}


# ---------------- train (or reuse a finished checkpoint) ----------------
CKPT = os.environ.get("CKPT")
if CKPT:
    hits = sorted(glob.glob(CKPT, recursive=True)); assert hits, f"checkpoint not found: {CKPT}"
    ck = hits[0]; name = os.environ.get("MODEL", "RFDETRSegLarge"); Seg = getattr(rfdetr, name)
    log_src = Path(ck).parent.parent / "train.log"
    if log_src.exists() and log_src.resolve() != (OUT / "train.log").resolve(): shutil.copy(log_src, OUT / "train.log")
    shutil.copy(ck, OUT / "rfdetr_seg_tight_best.pth")
    print("evaluating existing checkpoint", ck, "as", name, flush=True)
else:
    PRE = os.environ.get("PRETRAIN")   # start from earlier RoadWatch weights (fine-tune) instead of COCO
    plans = [(n, b, a) for n, b, a in (("RFDETRSegLarge", 2, 8), ("RFDETRSegMedium", 4, 4)) if hasattr(rfdetr, n)]
    if PRE: plans = plans[:1]
    if not plans: plans = [(next(n for n in ("RFDETRSegPreview", "RFDETRSegSmall") if hasattr(rfdetr, n)), 4, 4)]
    Seg = None
    for name, bs, acc in plans:
        run_dir = OUT / name; shutil.rmtree(run_dir, ignore_errors=True)
        print(f"\n=== training {name}: {EPOCHS} epochs, batch {bs} x accum {acc}, lr {LR} ===", flush=True)
        t0 = time.time()
        try:
            getattr(rfdetr, name)(**({"pretrain_weights": PRE} if PRE else {})).train(dataset_dir=str(COCO_DIR), epochs=EPOCHS, batch_size=bs, grad_accum_steps=acc,
                                          lr=LR, output_dir=str(run_dir), **early_stop_kw())
            Seg, RUN_DIR = getattr(rfdetr, name), run_dir
            print(f"{name} training took {(time.time() - t0) / 3600:.2f} h", flush=True)
            break
        except torch.cuda.OutOfMemoryError:
            print(f"{name} does not fit in GPU memory; trying the next size", flush=True)
            torch.cuda.empty_cache()
        except Exception:
            traceback.print_exc()
            if "out of memory" in traceback.format_exc().lower():
                torch.cuda.empty_cache(); continue
            raise
    assert Seg is not None, "no RF-DETR Seg model could be trained"
    ck = best_ckpt(RUN_DIR); shutil.copy(ck, OUT / "rfdetr_seg_tight_best.pth")
    print("best checkpoint:", ck, flush=True)

# ---------------- predict ----------------
model = Seg(pretrain_weights=ck)
try: model.optimize_for_inference()
except Exception: pass


def load_gt(split):
    g = json.load(open(COCO_DIR / split / "_annotations.coco.json"))
    for im in g["images"]: im["path"] = str(COCO_DIR / split / im["file_name"])
    return g


def predict(gt):
    out, t = [], 0.0
    for n, im in enumerate(gt["images"]):
        img = Image.open(im["path"]).convert("RGB")
        s0 = time.time(); det = model.predict(img, threshold=0.01); t += time.time() - s0
        if getattr(det, "mask", None) is None or len(det) == 0: continue
        for i in np.argsort(-det.confidence)[:100]:
            x0, y0, x1, y1 = [float(v) for v in det.xyxy[i]]
            rle = mu.encode(np.asfortranarray(det.mask[i].astype(np.uint8))); rle["counts"] = rle["counts"].decode()
            out.append({"image_id": im["id"], "raw_cls": int(det.class_id[i]), "bbox": [x0, y0, x1 - x0, y1 - y0],
                        "score": float(det.confidence[i]), "segmentation": rle})
        del det
        if n % 25 == 0: print(f"  predicted {n + 1}/{len(gt['images'])}", flush=True)
    return out, 1000 * t / max(len(gt["images"]), 1)


GT = {s: load_gt(s) for s in ("valid", "test")}
RAW = {s: predict(GT[s]) for s in GT}
ids = [d["raw_cls"] for s in RAW for d in RAW[s][0]]
SHIFT = 1 if ids and min(ids) >= 1 and max(ids) >= 5 else 0
print("class id shift:", SHIFT, flush=True)


def to_preds(raw):
    preds = []
    for d in raw:
        c = d["raw_cls"] - SHIFT
        if 0 <= c < len(SHORT): preds.append({k: v for k, v in d.items() if k != "raw_cls"} | {"category_id": c})
    return preds


PREDS = {s: to_preds(RAW[s][0]) for s in RAW}


# ---------------- score (same pycocotools code as the earlier comparison) ----------------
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
# pick confidence thresholds on VALID only
grid = [round(x, 2) for x in np.arange(0.05, 0.96, 0.05)]
vcurve = [(c, *prf(PREDS["valid"], GT["valid"], RLE["valid"], c)) for c in grid]
best_f1 = max(vcurve, key=lambda r: r[3])[0]
hp = [r for r in vcurve if r[1] >= 0.80 and r[2] > 0]
high_p = min(hp, key=lambda r: r[0])[0] if hp else max(vcurve, key=lambda r: (r[1], r[2]))[0]
print("valid threshold sweep (conf, P, R, F1):", *vcurve, sep="\n  ", flush=True)

Eb, Em = coco_eval(PREDS["test"], "bbox", GT["test"]), coco_eval(PREDS["test"], "segm", GT["test"])
res = {"model": Seg.__name__, "trained_on": "roadwatch_tight_dataset (tight masks)", "epochs_max": EPOCHS,
       "checkpoint": ck, "test_images": len(GT["test"]["images"]), "test_objects": len(GT["test"]["annotations"]),
       "mask_mAP50": round(Em.stats[1], 4), "mask_mAP50_95": round(Em.stats[0], 4),
       "mask_mAP50_95%CI": boot_ci(PREDS["test"], GT["test"]),
       "box_mAP50": round(Eb.stats[1], 4), "box_mAP50_95": round(Eb.stats[0], 4),
       "mask_AP50_per_class": per_class_ap50(Em), "ms_per_image": round(RAW["test"][1], 1)}
for tag, c in (("at_0.25", 0.25), ("at_best_F1_conf", best_f1), ("at_high_precision_conf", high_p)):
    P, R, F = prf(PREDS["test"], GT["test"], RLE["test"], c)
    res[tag] = {"conf": c, "precision": P, "recall": R, "F1": F}
json.dump(res, open(OUT / "test_results.json", "w"), indent=1)
print("\n==== TEST RESULTS ====\n" + json.dumps(res, indent=1), flush=True)

# example overlays: ground truth | prediction at the best-F1 threshold
pal = [(0, 200, 255), (255, 140, 0), (0, 120, 255), (0, 0, 230), (200, 60, 200)]
gt = GT["test"]; by_img = defaultdict(list)
for a in gt["annotations"]: by_img[a["image_id"]].append(a)
rows = []
for c in range(len(SHORT)):
    for im in [im for im in gt["images"] if any(a["category_id"] == c for a in by_img[im["id"]])][:2]:
        img = cv2.imread(im["path"]); tiles = []
        for masks in ([mu.decode(mu.merge(mu.frPyObjects(a["segmentation"], im["height"], im["width"]))) for a in by_img[im["id"]]],
                      None):
            ov = img.copy()
            if masks is None:
                items = [(mu.decode(d["segmentation"]), d["category_id"]) for d in PREDS["test"] if d["image_id"] == im["id"] and d["score"] >= best_f1]
            else:
                items = list(zip(masks, [a["category_id"] for a in by_img[im["id"]]]))
            for m, k in items: ov[m > 0] = pal[k]
            tiles.append(cv2.resize(cv2.addWeighted(img, 0.55, ov, 0.45, 0), (420, int(420 * im["height"] / im["width"]))))
        h = max(t.shape[0] for t in tiles)
        rows.append(np.hstack([cv2.copyMakeBorder(t, 0, h - t.shape[0], 0, 6, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for t in tiles]))
if rows:
    W = max(r.shape[1] for r in rows)
    cv2.imwrite(str(OUT / "test_examples_truth_vs_rfdetr.jpg"),
                np.vstack([cv2.copyMakeBorder(r, 0, 6, 0, W - r.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255)) for r in rows]))
PACK = WORK / "rfdetr_tight_results"; shutil.rmtree(PACK, ignore_errors=True); PACK.mkdir()
for f in OUT.iterdir():
    if f.is_file(): shutil.copy(f, PACK / f.name)
shutil.make_archive(str(PACK), "zip", PACK)
print("DONE. Files:", sorted(p.name for p in OUT.iterdir()), flush=True)
