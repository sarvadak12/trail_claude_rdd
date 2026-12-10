"""Train RF-DETR Seg (Large) on the final checked RoadWatch dataset (RW_coco: 2,163 train / 104 valid / 109 test)
and publish it as GitHub release rfdetr-model-v2.

Kaggle notebook, GPU T4/P100, Internet on, secret GITHUB_TOKEN. One cell:
    !wget -q -O run.py https://raw.githubusercontent.com/sarvadak12/trail_rdd/main/training/rw_final_train.py  (or paste)
    !python -u run.py

TIME_MIN caps the training (GPU quota). When it runs out, training is stopped and the best checkpoint
saved so far is scored on the untouched test split. PRETRAIN=1 starts from the rfdetr-model-v1 weights.
"""
import glob, hashlib, os, subprocess, sys, time, zipfile
from pathlib import Path
import requests

REPO = "sarvadak12/trail_rdd"
TIME_MIN = float(os.environ.get("TIME_MIN", 70))
W = Path("/kaggle/working"); W.mkdir(exist_ok=True)
try:
    from kaggle_secrets import UserSecretsClient
    TOKEN = UserSecretsClient().get_secret("GITHUB_TOKEN")
except Exception:
    TOKEN = os.environ.get("GITHUB_TOKEN")
H = {"Authorization": f"Bearer {TOKEN}"} if TOKEN else {}


def raw(path, ref):
    r = requests.get(f"https://api.github.com/repos/{REPO}/contents/{path}?ref={ref}",
                     headers={**H, "Accept": "application/vnd.github.raw"}, timeout=300)
    r.raise_for_status(); return r.content


def sh(cmd): print("$", cmd, flush=True); subprocess.run(cmd, shell=True, check=True)


# 1. code + dataset
for f in ("rfdetr_tight_train.py", "push_rfdetr_model.py"):
    (W / f).write_bytes(raw(f"training/{f}", "main"))
DS = W / "RW"
if not (DS / "coco" / "test" / "_annotations.coco.json").exists():
    z = W / "RW_coco.zip"
    with open(z, "wb") as out:
        for i in range(20):
            try: out.write(raw(f"RW_coco.zip.part{i:02d}", "dataset")); print("part", i, flush=True)
            except requests.HTTPError: break
    want = raw("RW_coco.sha256", "dataset").decode().split()[0]
    got = hashlib.sha256(z.read_bytes()).hexdigest()
    assert got == want, f"zip damaged: {got} != {want}"
    zipfile.ZipFile(z).extractall(DS); z.unlink()
COCO = DS / "coco"

# 2. start weights (rfdetr-model-v1)
env = dict(os.environ, COCO_DIR=str(COCO), EPOCHS=os.environ.get("EPOCHS", "12"))
if os.environ.get("PRETRAIN", "1") == "1":
    rel = requests.get(f"https://api.github.com/repos/{REPO}/releases/tags/rfdetr-model-v1", headers=H, timeout=60).json()
    a = next(a for a in rel["assets"] if a["name"] == "rfdetr_seg_tight_best.pth")
    r = requests.get(a["url"], headers={**H, "Accept": "application/octet-stream"}, timeout=600); r.raise_for_status()
    (W / "v1.pth").write_bytes(r.content); env["PRETRAIN"] = str(W / "v1.pth")
    print("starting from rfdetr-model-v1 weights", flush=True)
else:
    env.pop("PRETRAIN", None)

sh("pip install -q \"rfdetr[train,loggers]\" pycocotools faster-coco-eval 2>&1 | tail -3")

# 3. train with a time cap, then score
OUT = W / "rfdetr_tight"; OUT.mkdir(exist_ok=True)
log = open(OUT / "train.log", "w")
p = subprocess.Popen([sys.executable, "-u", str(W / "rfdetr_tight_train.py")], env=env, stdout=subprocess.PIPE,
                     stderr=subprocess.STDOUT, text=True, cwd=W)
t0, stopped = time.time(), False
import threading
def pump():
    for line in p.stdout: print(line, end="", flush=True); log.write(line); log.flush()
th = threading.Thread(target=pump, daemon=True); th.start()
while p.poll() is None:
    time.sleep(20)
    scoring = any(OUT.glob("rfdetr_seg_tight_best.pth"))
    if not scoring and time.time() - t0 > TIME_MIN * 60 and glob.glob(str(OUT / "RFDETRSeg*" / "checkpoint_best*.pth")):
        print(f"\n*** time cap {TIME_MIN} min reached: stopping training, scoring best checkpoint so far ***", flush=True)
        p.kill(); p.wait(); stopped = True
th.join(timeout=30)
if stopped:
    best = sorted(glob.glob(str(OUT / "RFDETRSeg*" / "checkpoint_best_total.pth")) or
                  glob.glob(str(OUT / "RFDETRSeg*" / "checkpoint_best*.pth")))[0]
    env2 = dict(env, CKPT=best, MODEL="RFDETRSegLarge")
    subprocess.run([sys.executable, "-u", str(W / "rfdetr_tight_train.py")], env=env2, check=True, cwd=W)
else:
    assert p.returncode == 0, "training failed"
log.close()
for f in glob.glob(str(OUT / "RFDETRSeg*" / "checkpoint*.pth")): os.remove(f)   # keep Output small

# 4. publish
sh(f'cd {W} && TAG=rfdetr-model-v2 NAME="RFDETR model v2 (final checked dataset)" python -u push_rfdetr_model.py')
print("ALL DONE", flush=True)
