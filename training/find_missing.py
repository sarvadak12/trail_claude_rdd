"""Find damage that has no label yet, for human review.

Kaggle: GPU, Internet on, Inputs = roadwatch-tight-relabel output (crack_unet_r34.pth, sam2.1_b.pt,
RFDETRSegLarge checkpoint) and the GITHUB_TOKEN secret.
    !python -u find_missing.py

For every photo of the cleaned dataset (dataset branch: clean_ds.zip):
  * RF-DETR Seg Large proposes damage (conf >= CONF); proposals that overlap an existing label are ignored;
  * each remaining proposal becomes a candidate with a refined mask (crack model for cracks, SAM 2 otherwise);
  * candidates are drawn as numbered crops (left: photo, right: proposed mask) for a person to accept or reject.
Close-up crack photos (CRACK500, CFD) are skipped: their official masks already cover every crack.
Output (GitHub release 'missing-candidates-v1'): candidates.json (masks as polygons) + review sheets.
"""
import glob, hashlib, json, os, shutil, subprocess, sys, urllib.request, time
from pathlib import Path
import numpy as np, cv2, torch

WORK, TMP = Path("/kaggle/working"), Path("/kaggle/temp"); TMP.mkdir(exist_ok=True)
CONF = float(os.environ.get("CONF", 0.45))
RAW = "https://raw.githubusercontent.com/sarvadak12/trail_rdd/main/training/"
for f in ("relabel_lib.py",):
    urllib.request.urlretrieve(RAW + f, TMP / f)
sys.path.insert(0, str(TMP))
import relabel_lib as R

def find(p):
    h = sorted(glob.glob(p, recursive=True)); assert h, p; return h[0]

dl = TMP / "dl"; shutil.rmtree(dl, ignore_errors=True)
subprocess.run(["git", "clone", "-q", "--depth", "1", "-b", "dataset", "https://github.com/sarvadak12/trail_rdd.git", str(dl)], check=True)
z = TMP / "clean_ds.zip"
with open(z, "wb") as f:
    for part in sorted(dl.glob("clean_ds.zip.part*")): f.write(part.read_bytes())
assert hashlib.sha256(z.read_bytes()).hexdigest() == (dl / "clean_ds.sha256").read_text().strip(), "download corrupt"
DS = TMP / "clean"; shutil.rmtree(DS, ignore_errors=True); shutil.unpack_archive(z, DS)

import segmentation_models_pytorch as smp
from ultralytics import SAM
import rfdetr
from PIL import Image
dev = "cuda"
MEAN = np.array([0.485, 0.456, 0.406], np.float32); STD = np.array([0.229, 0.224, 0.225], np.float32)
net = smp.Unet("resnet34", encoder_weights=None, classes=1).to(dev)
net.load_state_dict(torch.load(find("/kaggle/input/**/crack_unet_r34.pth"), map_location=dev)); net.eval()

def crack_prob(img, x0, y0, x1, y1):
    h, w = img.shape[:2]; pad = 16
    a0, b0, a1, b1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
    crop = img[b0:b1, a0:a1]; ch, cw = crop.shape[:2]; best = np.zeros((ch, cw), np.float32)
    for s in (1.0, 2.0):
        s = min(s, 1536 / max(ch, cw)); H, W = max(32, round(ch * s)), max(32, round(cw * s))
        r = cv2.resize(crop, (W, H)); PH, PW = (32 - H % 32) % 32, (32 - W % 32) % 32
        r = cv2.copyMakeBorder(r, 0, PH, 0, PW, cv2.BORDER_REFLECT_101)
        x = (cv2.cvtColor(r, cv2.COLOR_BGR2RGB).astype(np.float32) / 255 - MEAN) / STD
        with torch.no_grad(), torch.autocast("cuda"):
            p = net(torch.from_numpy(x.transpose(2, 0, 1))[None].to(dev)).sigmoid()[0, 0, :H, :W].float().cpu().numpy()
        best = np.maximum(best, cv2.resize(p, (cw, ch)))
    out = np.zeros((h, w), np.float32); out[b0:b1, a0:a1] = best
    return out

sam = SAM(find("/kaggle/input/**/sam2.1_b.pt"))
def sam_mask(img, box):
    try:
        r = sam(img, bboxes=[box], verbose=False)[0]
        return None if r.masks is None else (r.masks.data[0].cpu().numpy() > 0.5).astype(np.uint8)
    except Exception:
        return None

rf = rfdetr.RFDETRSegLarge(pretrain_weights=find("/kaggle/input/**/RFDETRSegLarge/checkpoint_best_total.pth"))

cands = []; tiles = []
t0 = time.time()
for split in ("train", "valid", "test"):
    g = json.load(open(DS / split / "_annotations.coco.json"))
    by = {}
    for a in g["annotations"]: by.setdefault(a["image_id"], []).append(a)
    for k, im in enumerate(g["images"]):
        if im["file_name"].startswith(("CRACK500", "CFD")): continue
        img = cv2.imread(str(DS / split / im["file_name"])); h, w = img.shape[:2]
        have = np.zeros((h, w), np.uint8)
        for a in by.get(im["id"], []):
            for p in a["segmentation"]:
                if len(p) >= 6: cv2.fillPoly(have, [np.round(np.array(p).reshape(-1, 2)).astype(np.int32)], 1)
        have = cv2.dilate(have, np.ones((15, 15), np.uint8))
        det = rf.predict(Image.fromarray(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)), threshold=CONF)
        if getattr(det, "mask", None) is None or len(det) == 0: continue
        paint = R.paint_mask(img)
        for i in range(len(det)):
            c = int(det.class_id[i]); c = c - 1 if c >= 5 else c
            if not 0 <= c < 5: continue
            dm = det.mask[i].astype(np.uint8)
            if dm.shape != (h, w): dm = cv2.resize(dm, (w, h), interpolation=cv2.INTER_NEAREST)
            if dm.sum() < 40 or (dm & have).sum() > 0.2 * dm.sum(): continue          # already labelled
            x0, y0, x1, y1 = [int(v) for v in det.xyxy[i]]
            if c in (0, 1, 2):
                mk, how = R.tighten(img, c, R.mask_polys(dm) or [np.array([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], float)], crack_prob, sam_mask, paint=paint)
            else:
                sm = sam_mask(img, [x0, y0, x1, y1])
                if sm is not None: sm = R.clean(sm & cv2.dilate(dm, np.ones((9, 9), np.uint8)), 20)
                mk, how = (sm, "SAM 2") if sm is not None and sm.sum() and R.iou(sm, dm) >= 0.5 else (dm, "RF-DETR mask")
            polys = R.mask_polys(mk)
            if not polys or mk.sum() < 30: continue
            n = len(cands)
            cands.append({"n": n, "split": split, "image_id": im["id"], "file": im["file_name"], "cls": c, "conf": round(float(det.confidence[i]), 3),
                          "how": how, "polygons": [p.reshape(-1).round(1).tolist() for p in polys]})
            # review tile: wide context crop | same with the proposed mask
            pad = int(0.8 * max(x1 - x0, y1 - y0)) + 40
            a0, b0, a1, b1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
            ov = img.copy(); ov[mk > 0] = R.COLOURS[c]
            ov = cv2.addWeighted(img, 0.5, ov, 0.5, 0)
            cv2.rectangle(ov, (x0, y0), (x1, y1), (255, 255, 255), max(1, w // 600))
            L, Rr = img[b0:b1, a0:a1], ov[b0:b1, a0:a1]
            s = 260 / max(L.shape[:2]); L, Rr = [cv2.resize(x, (max(1, int(x.shape[1] * s)), max(1, int(x.shape[0] * s)))) for x in (L, Rr)]
            t = np.full((300, 530, 3), 255, np.uint8); t[:L.shape[0], :L.shape[1]] = L; t[:Rr.shape[0], 270:270 + Rr.shape[1]] = Rr
            cv2.putText(t, f"#{n} {R.SHORT[c]} {det.confidence[i]:.2f}", (4, 290), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA)
            tiles.append(cv2.copyMakeBorder(t, 2, 2, 2, 2, cv2.BORDER_CONSTANT, value=(170, 170, 170)))
        if k % 100 == 0: print(f"  {split} {k}/{len(g['images'])}  candidates so far {len(cands)}  ({time.time() - t0:.0f}s)", flush=True)

OUT = WORK / "missing"; shutil.rmtree(OUT, ignore_errors=True); OUT.mkdir()
json.dump(cands, open(OUT / "candidates.json", "w"))
for b in range(0, len(tiles), 24):
    part = tiles[b:b + 24]
    while len(part) % 3: part.append(np.full_like(tiles[0], 255))
    cv2.imwrite(str(OUT / f"cand_{b // 24:02d}.jpg"), np.vstack([np.hstack(part[i:i + 3]) for i in range(0, len(part), 3)]), [cv2.IMWRITE_JPEG_QUALITY, 85])
from collections import Counter
print("CANDIDATES:", len(cands), dict(Counter(R.SHORT[c["cls"]] for c in cands)), flush=True)
zp = shutil.make_archive(str(WORK / "missing_candidates"), "zip", OUT)

import requests
from kaggle_secrets import UserSecretsClient
H = {"Authorization": "Bearer " + UserSecretsClient().get_secret("GITHUB_TOKEN"), "Accept": "application/vnd.github+json"}
api, TAG = "https://api.github.com/repos/sarvadak12/trail_rdd", "missing-candidates-v1"
r = requests.get(f"{api}/releases/tags/{TAG}", headers=H)
rel = r.json() if r.status_code == 200 else requests.post(f"{api}/releases", headers=H, json={"tag_name": TAG, "name": "Missing-damage candidates (for review)", "target_commitish": "main"}).json()
for a in rel.get("assets", []): requests.delete(f"{api}/releases/assets/{a['id']}", headers=H)
with open(zp, "rb") as fh:
    u = requests.post(rel["upload_url"].split("{")[0], params={"name": "missing_candidates.zip"}, data=fh, headers={**H, "Content-Type": "application/zip"}, timeout=1800)
u.raise_for_status(); print("UPLOADED", u.json()["browser_download_url"], flush=True)
