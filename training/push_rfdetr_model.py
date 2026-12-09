"""Publish the trained RF-DETR Seg model to GitHub as a release called "RFDETR model".

Run in a small Kaggle notebook (CPU is enough) that has:
  * Input: the output of roadwatch-tight-relabel Version 3 (or any version with rfdetr_tight/ in it)
  * Add-ons -> Secrets: GITHUB_TOKEN = a GitHub token with Contents read/write on sarvadak12/trail_rdd
Then:  !python push_rfdetr_model.py

The release gets: rfdetr_seg_tight_best.pth (weights only, for inference), test_results.json,
test_examples_truth_vs_rfdetr.jpg, train.log. Download links are printed at the end.
"""
import glob, json, os, sys
from pathlib import Path
import requests, torch

REPO, TAG, NAME = "sarvadak12/trail_rdd", "rfdetr-model-v1", "RFDETR model"
try:
    from kaggle_secrets import UserSecretsClient
    TOKEN = UserSecretsClient().get_secret("GITHUB_TOKEN")
except Exception:
    TOKEN = os.environ.get("GITHUB_TOKEN")
assert TOKEN, "add a Kaggle secret named GITHUB_TOKEN first"
H = {"Authorization": f"Bearer {TOKEN}", "Accept": "application/vnd.github+json"}

hits = sorted(glob.glob("/kaggle/input/**/rfdetr_seg_tight_best.pth", recursive=True)) or \
       sorted(glob.glob("/kaggle/working/**/rfdetr_seg_tight_best.pth", recursive=True))
assert hits, "rfdetr_seg_tight_best.pth not found in the inputs"
src = Path(hits[0]); folder = src.parent
out = Path("/kaggle/working/rfdetr_release"); out.mkdir(exist_ok=True)

# weights only (drops optimizer state) so the file is small and loads with RFDETRSeg*(pretrain_weights=...)
ck = torch.load(src, map_location="cpu", weights_only=False)
slim = {k: ck[k] for k in ("model", "args") if k in ck} if isinstance(ck, dict) and "model" in ck else ck
torch.save(slim, out / "rfdetr_seg_tight_best.pth")
files = [out / "rfdetr_seg_tight_best.pth"] + [folder / f for f in ("test_results.json", "test_examples_truth_vs_rfdetr.jpg", "train.log") if (folder / f).exists()]
res = json.load(open(folder / "test_results.json")) if (folder / "test_results.json").exists() else {}

body = ["RF-DETR Seg model trained on the RoadWatch tight-mask dataset (971 images: 755 train, 107 valid, 109 test).", ""]
if res:
    body += [f"- Model: {res.get('model')}",
             f"- Test mask mAP50: {res.get('mask_mAP50')} (95% CI {res.get('mask_mAP50_95%CI')}), mask mAP50-95: {res.get('mask_mAP50_95')}",
             f"- Best-F1 setting: {res.get('at_best_F1_conf')}",
             f"- High-precision setting: {res.get('at_high_precision_conf')}",
             f"- Per-class mask AP50: {res.get('mask_AP50_per_class')}"]
body += ["", "Load: `from rfdetr import RFDETRSegLarge; m = RFDETRSegLarge(pretrain_weights='rfdetr_seg_tight_best.pth')`"]

api = f"https://api.github.com/repos/{REPO}"
r = requests.get(f"{api}/releases/tags/{TAG}", headers=H)
if r.status_code == 200:
    rel = r.json()
    for a in rel.get("assets", []): requests.delete(f"{api}/releases/assets/{a['id']}", headers=H)
    requests.patch(f"{api}/releases/{rel['id']}", headers=H, json={"name": NAME, "body": "\n".join(body)})
else:
    r = requests.post(f"{api}/releases", headers=H, json={"tag_name": TAG, "name": NAME, "body": "\n".join(body), "target_commitish": "main"})
    r.raise_for_status(); rel = r.json()
up = rel["upload_url"].split("{")[0]
for f in files:
    with open(f, "rb") as fh:
        a = requests.post(up, params={"name": f.name}, data=fh,
                          headers={**H, "Content-Type": "application/octet-stream"}, timeout=1800)
    a.raise_for_status()
    print(f"uploaded {f.name} ({f.stat().st_size / 1e6:.1f} MB): {a.json()['browser_download_url']}")
print("release page:", rel["html_url"])
