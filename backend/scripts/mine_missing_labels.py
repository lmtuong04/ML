"""Tim cac bien bao CHUA CO NHAN trong tap detector (biển chính + biển phụ).

Chay detector hien tai voi nguong thap, giu cac khung du doan khong trung voi
khung nhan nao (IoU < IOU_MATCH) -> ung vien thieu nhan. Luu ra JSON + anh crop
de duyet tay bang review_missing_labels.html.

Chay:
    python backend/scripts/mine_missing_labels.py --data "D:/20261/DATA_ML/Traffic Sign Detection" --split test --prefix maitam
"""
import argparse
import glob
import json
import os

from PIL import Image
from ultralytics import YOLO

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DET_PATH = os.path.join(ROOT, "models", "detector", "best.pt")
IOU_MATCH = 0.3


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / u if u else 0


def read_gt(path, w, h):
    boxes = []
    if os.path.exists(path):
        for line in open(path, encoding="utf-8"):
            p = line.split()
            if len(p) >= 5:
                cx, cy, bw, bh = map(float, p[1:5])
                boxes.append([(cx - bw / 2) * w, (cy - bh / 2) * h, (cx + bw / 2) * w, (cy + bh / 2) * h])
    return boxes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--split", default="test")
    ap.add_argument("--prefix", default="maitam")
    ap.add_argument("--conf", type=float, default=0.1)
    ap.add_argument("--imgsz", type=int, default=1280)
    ap.add_argument("--out", default=None)
    a = ap.parse_args()

    out = a.out or os.path.join(ROOT, "ketqua", "thieu_nhan", f"{a.split}_{a.prefix}")
    os.makedirs(os.path.join(out, "crops"), exist_ok=True)
    det = YOLO(DET_PATH)
    imgs = sorted(glob.glob(f"{a.data}/images/{a.split}/{a.prefix}_*"))
    cands, n_gt = [], 0
    for i, ip in enumerate(imgs):
        name = os.path.basename(ip)
        im = Image.open(ip).convert("RGB")
        W, H = im.size
        gt = read_gt(f"{a.data}/labels/{a.split}/{os.path.splitext(name)[0]}.txt", W, H)
        n_gt += len(gt)
        r = det.predict(ip, imgsz=a.imgsz, conf=a.conf, verbose=False, device="cpu")[0]
        for xyxy, c in zip(r.boxes.xyxy.tolist(), r.boxes.conf.tolist()):
            if max((iou(xyxy, g) for g in gt), default=0) >= IOU_MATCH:
                continue
            x1, y1, x2, y2 = xyxy
            bw, bh = x2 - x1, y2 - y1
            cid = f"{os.path.splitext(name)[0]}_{len([k for k in cands if k['image'] == name])}"
            # crop co ngu canh: gap 3 lan khung, toi thieu 96px
            s = max(bw, bh) * 1.5 + 48
            cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
            crop = im.crop((max(0, cx - s), max(0, cy - s), min(W, cx + s), min(H, cy + s)))
            ox, oy = max(0, cx - s), max(0, cy - s)
            crop.save(os.path.join(out, "crops", cid + ".jpg"), quality=90)
            cands.append({
                "id": cid, "image": name, "split": a.split, "conf": round(c, 4),
                "xyxy": [round(v, 1) for v in xyxy], "img_wh": [W, H],
                "yolo": [round((x1 + x2) / 2 / W, 6), round((y1 + y2) / 2 / H, 6), round(bw / W, 6), round(bh / H, 6)],
                "box_in_crop": [round(x1 - ox, 1), round(y1 - oy, 1), round(x2 - ox, 1), round(y2 - oy, 1)],
                "crop_wh": list(crop.size),
            })
        if (i + 1) % 50 == 0:
            print(f"{i + 1}/{len(imgs)}  ung_vien={len(cands)}", flush=True)
    cands.sort(key=lambda d: -d["conf"])
    json.dump({"split": a.split, "prefix": a.prefix, "n_images": len(imgs), "n_gt": n_gt,
               "conf": a.conf, "imgsz": a.imgsz, "candidates": cands},
              open(os.path.join(out, "candidates.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"Xong: {len(imgs)} anh, {n_gt} khung nhan, {len(cands)} ung vien thieu nhan -> {out}")


if __name__ == "__main__":
    main()
