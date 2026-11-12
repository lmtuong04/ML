"""Danh gia bu detector (tap test) va ca pipeline detector -> classifier tren may ca nhan.

Tuong ung cell 8 va cell 10 cua notebooks/train_detector_pipeline_kaggle.ipynb,
nhung luon luu ket qua ra file (ke ca khi chi co detector) va ghep khung theo
cach khong dung lai mot khung du doan cho hai bien.

Chay:
    python backend/scripts/eval_detector_pipeline.py --data "D:/20261/DATA_ML/Traffic Sign Detection"
Ket qua: backend/ketqua/ket_qua_bo_sung/
"""
import argparse
import glob
import json
import os
import time

import pandas as pd
from PIL import Image
from ultralytics import YOLO

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DET_PATH = os.path.join(ROOT, "models", "detector", "best.pt")
CLF_PATH = os.path.join(ROOT, "models", "classifier", "best.pt")
DET_IMG, CLS_IMG = 960, 160
CROP_PAD, CLS_MIN_CONF, DET_CONF = 0.12, 0.5, 0.25


def crop_pad(im, xyxy, pad=CROP_PAD):
    x1, y1, x2, y2 = xyxy
    w, h = x2 - x1, y2 - y1
    return im.crop((max(0, x1 - w * pad), max(0, y1 - h * pad),
                    min(im.width, x2 + w * pad), min(im.height, y2 + h * pad)))


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    inter = ix * iy
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / u if u else 0


def eval_detector(det, data, out, device):
    report = {}
    for subset in ("maitam", "bienbao", None):
        tag = subset or "tat_ca"
        if subset:
            lst = os.path.join(out, f"test_{subset}.txt")
            with open(lst, "w", encoding="utf-8") as f:
                f.write("\n".join(sorted(glob.glob(f"{data}/images/test/{subset}_*"))))
            y = os.path.join(out, f"det_{subset}.yaml")
            val_key = lst
        else:
            y = os.path.join(out, "det_test.yaml")
            val_key = "images/test"
        with open(y, "w", encoding="utf-8") as f:
            # lay ten lop tu model: 1 lop (bien_bao) hoac 2 lop (bien_bao, bien_phu) sau khi gan nhan bo sung
            names = [det.names[i] for i in sorted(det.names)]
            f.write(f'path: {data}\ntrain: images/train\nval: {val_key}\nnc: {len(names)}\nnames: {json.dumps(names)}\n')
        m = det.val(data=y, split="val", imgsz=DET_IMG, batch=8, device=device, plots=(subset is None),
                    verbose=False, project=out, name=f"det_eval_{tag}", exist_ok=True)
        n_img = len(glob.glob(f"{data}/images/test/{subset}_*" if subset else f"{data}/images/test/*"))
        report[tag] = dict(so_anh=n_img, precision=float(m.box.mp), recall=float(m.box.mr),
                           mAP50=float(m.box.map50), mAP50_95=float(m.box.map),
                           toc_do_ms=dict(m.speed))
        if len(names) > 1:
            report[tag]["theo_lop"] = {
                names[c]: dict(precision=float(m.box.p[i]), recall=float(m.box.r[i]),
                               mAP50=float(m.box.ap50[i]), mAP50_95=float(m.box.ap[i]))
                for i, c in enumerate(m.box.ap_class_index)}
        print(f"[detector] {tag:8s} P={m.box.mp:.3f} R={m.box.mr:.3f} "
              f"mAP50={m.box.map50:.3f} mAP50-95={m.box.map:.3f} speed={m.speed}", flush=True)
        with open(os.path.join(out, "det_test_metrics.json"), "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
    return report


def eval_pipeline(det, clf, data, out, device):
    gt_all = json.load(open(os.path.join(data, "test_gt.json"), encoding="utf-8"))
    rows, times = [], []
    for name, gts in sorted(gt_all.items()):
        path = os.path.join(data, "images", "test", name)
        if not os.path.exists(path):
            continue
        t0 = time.perf_counter()
        im = Image.open(path).convert("RGB")
        r = det.predict(path, imgsz=DET_IMG, conf=DET_CONF, classes=[0], device=device, verbose=False)[0]
        boxes = r.boxes.xyxy.cpu().numpy().tolist()
        confs = r.boxes.conf.cpu().numpy().tolist()
        preds = clf.predict([crop_pad(im, b) for b in boxes], imgsz=CLS_IMG, device=device,
                            verbose=False) if boxes else []
        times.append(time.perf_counter() - t0)
        items = []
        for b, c, p in zip(boxes, confs, preds):
            code = clf.names[int(p.probs.top1)]
            cc = float(p.probs.top1conf)
            items.append(dict(xyxy=b, det_conf=c, code=code if cc >= CLS_MIN_CONF else "khong_ro", cls_conf=cc))
        W, H = im.size
        used = set()
        for g in gts:
            if g["code"] is None:
                continue
            x, y, w, h = g["box"]
            gb = [(x - w / 2) * W, (y - h / 2) * H, (x + w / 2) * W, (y + h / 2) * H]
            free = [k for k in range(len(items)) if k not in used]
            j = max(free, key=lambda k: iou(gb, items[k]["xyxy"]), default=None)
            best_iou = iou(gb, items[j]["xyxy"]) if j is not None else 0.0
            found = j is not None and best_iou >= 0.5
            if found:
                used.add(j)
            rows.append(dict(anh=name, ma_that=g["code"], clf_da_thay=g["clf_seen"],
                             canh_nho_px=round(min(gb[2] - gb[0], gb[3] - gb[1]), 1),
                             tim_thay=found, iou=round(best_iou, 3),
                             ma_du_doan=items[j]["code"] if found else None,
                             det_conf=round(items[j]["det_conf"], 3) if found else None,
                             cls_conf=round(items[j]["cls_conf"], 3) if found else None))
    df = pd.DataFrame(rows)
    df["dung"] = df.tim_thay & (df.ma_du_doan == df.ma_that)
    df["nho"] = df.canh_nho_px < 20
    df.to_csv(os.path.join(out, "pipeline_predictions.csv"), index=False, encoding="utf-8-sig")

    res = {}
    for key, sub in (("chua_thay", df[~df.clf_da_thay]), ("da_thay", df[df.clf_da_thay]), ("tat_ca", df)):
        n = len(sub)
        found = sub[sub.tim_thay]
        res[key] = dict(
            so_bien=n,
            ti_le_tim_thay=float(sub.tim_thay.mean()),
            ti_le_dung_ca_2_buoc=float(sub.dung.mean()),
            dung_khi_tim_thay=float(found.dung.mean()) if len(found) else 0.0,
            ti_le_khong_ro_khi_tim_thay=float((found.ma_du_doan == "khong_ro").mean()) if len(found) else 0.0,
            so_bien_nho_duoi_20px=int(sub.nho.sum()),
            dung_bien_nho_duoi_20px=float(sub[sub.nho].dung.mean()) if sub.nho.any() else None,
            dung_bien_lon=float(sub[~sub.nho].dung.mean()) if (~sub.nho).any() else None,
            tim_thay_bien_nho=float(sub[sub.nho].tim_thay.mean()) if sub.nho.any() else None,
            tim_thay_bien_lon=float(sub[~sub.nho].tim_thay.mean()) if (~sub.nho).any() else None,
        )
        print(f"[pipeline] {key}: " + ", ".join(f"{a}={b:.3f}" if isinstance(b, float) else f"{a}={b}"
                                               for a, b in res[key].items()), flush=True)
    res["thoi_gian_ms_moi_anh"] = dict(trung_vi=float(pd.Series(times[3:]).median() * 1000),
                                       trung_binh=float(pd.Series(times[3:]).mean() * 1000), so_anh=len(times))
    print("[pipeline] time", res["thoi_gian_ms_moi_anh"], flush=True)
    return res


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--skip-detector", action="store_true")
    a = ap.parse_args()
    data = os.path.abspath(a.data).replace("\\", "/")
    out = os.path.join(ROOT, "ketqua", "ket_qua_bo_sung")
    os.makedirs(out, exist_ok=True)
    det, clf = YOLO(DET_PATH), YOLO(CLF_PATH)
    det_report = {} if a.skip_detector else eval_detector(det, data, out, a.device)
    pipe = eval_pipeline(det, clf, data, out, a.device)
    with open(os.path.join(out, "pipeline_metrics.json"), "w", encoding="utf-8") as f:
        json.dump(dict(detector=det_report, pipeline=pipe), f, ensure_ascii=False, indent=2)
    print("Da luu vao", out)


if __name__ == "__main__":
    main()
