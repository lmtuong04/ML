"""Quy trinh gan nhan bo sung cho detector (2 lop: 0=bien_bao, 1=bien_phu).

Buoc 1  prepare : tao thu muc lam viec <data>/relabel/<split>_<prefix>/ gom
          - anh (hard link, khong ton dung luong) cua cac anh maitam
          - nhan YOLO dien san = nhan cu + ung vien thieu nhan (conf >= --min-conf)
          - classes.txt (bien_bao, bien_phu)
        -> mo bang X-AnyLabeling / labelImg (che do YOLO), xoa khung sai, ve them
           bien phu (lop 1) va bien bi sot.
Buoc 2  apply   : sao luu labels/<split> -> labels_backup_<ngay>/<split>, chep nhan da
          sua de len labels/<split>, cap nhat data.yaml thanh 2 lop.

Chay:
    python backend/scripts/relabel_detector.py prepare --data "D:/20261/DATA_ML/Traffic Sign Detection" --split test
    python backend/scripts/relabel_detector.py apply   --data "D:/20261/DATA_ML/Traffic Sign Detection" --split test
"""
import argparse
import datetime
import glob
import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLASSES = ["bien_bao", "bien_phu"]


def prepare(a):
    work = os.path.join(a.data, "relabel", f"{a.split}_{a.prefix}{a.suffix}")
    if os.path.exists(work) and not a.force:
        raise SystemExit(f"{work} da ton tai (co the dang sua do). Dung --force neu muon tao lai.")
    os.makedirs(work, exist_ok=True)
    cj = os.path.join(ROOT, "ketqua", "thieu_nhan", f"{a.split}_{a.prefix}", "candidates.json")
    cands = json.load(open(cj, encoding="utf-8"))["candidates"] if os.path.exists(cj) else []
    if not cands:
        print(f"!! Khong co {cj} - chi chep nhan cu.")
    by_img = {}
    for c in cands:
        if c["conf"] >= a.min_conf:
            by_img.setdefault(c["image"], []).append(c)

    imgs = sorted(glob.glob(f"{a.data}/images/{a.split}/{a.prefix}_*"))
    n_add, n_sub, todo, only_sub = 0, 0, [], []
    for ip in imgs:
        name = os.path.basename(ip)
        stem = os.path.splitext(name)[0]
        dst = os.path.join(work, name)
        if not os.path.exists(dst):
            try:
                os.link(ip, dst)
            except OSError:
                shutil.copy2(ip, dst)
        old = os.path.join(a.data, "labels", a.split, stem + ".txt")
        lines = [l.strip() for l in open(old, encoding="utf-8")] if os.path.exists(old) else []
        lines = [l for l in lines if l]
        if a.prefix == "bienbao":
            lines = remap_bienbao(stem, lines, a.bienbao_src)
            k = [l.split()[0] for l in lines]
            n_sub += k.count("1")
            if "1" in k and "0" not in k:
                only_sub.append(name)
        for c in by_img.get(name, []):
            # bo qua neu da co khung gan trung (vd. nhan da apply o vong truoc)
            if any(iou_yolo(c["yolo"], [float(v) for v in l.split()[1:5]]) > 0.5 for l in lines):
                continue
            lines.append("0 " + " ".join(f"{v:.6f}" for v in c["yolo"]))
            n_add += 1
        with open(os.path.join(work, stem + ".txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + ("\n" if lines else ""))
        if name in by_img:
            todo.append(f"{name}\t{len(by_img[name])} ung vien, conf max {max(c['conf'] for c in by_img[name]):.2f}")
    with open(os.path.join(work, "classes.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(CLASSES) + "\n")
    with open(os.path.join(work, "_anh_co_ung_vien.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(todo) + "\n")
    if a.prefix == "bienbao":
        # anh chi co bien phu -> gan nhu chac chan thieu khung bien chinh phia tren, uu tien sua truoc
        with open(os.path.join(work, "_anh_chi_co_bien_phu.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(only_sub) + "\n")
    print(f"{work}: {len(imgs)} anh, them {n_add} khung ung vien vao {len(todo)} anh"
          + (f", {n_sub} khung doi sang bien_phu, {len(only_sub)} anh chi co bien phu." if a.prefix == "bienbao" else "."))


def iou_yolo(a, b):
    ax1, ay1, ax2, ay2 = a[0] - a[2] / 2, a[1] - a[3] / 2, a[0] + a[2] / 2, a[1] + a[3] / 2
    bx1, by1, bx2, by2 = b[0] - b[2] / 2, b[1] - b[3] / 2, b[0] + b[2] / 2, b[1] + b[3] / 2
    inter = max(0, min(ax2, bx2) - max(ax1, bx1)) * max(0, min(ay2, by2) - max(ay1, by1))
    u = a[2] * a[3] + b[2] * b[3] - inter
    return inter / u if u else 0


def remap_bienbao(stem, lines, src_root):
    """Anh bienbao_<split>_<ten goc>: lay lop goc tu bienbao.v6 darknet, S.5xx (id >= 98) -> lop 1."""
    sp, rest = stem[len("bienbao_"):].split("_", 1)
    src = os.path.join(src_root, sp, rest + ".txt")
    src_rows = [l.split() for l in open(src, encoding="utf-8") if l.strip()]
    out = []
    for l in lines:
        p = l.split()
        k = "0"
        for s in src_rows:
            if all(abs(float(x) - float(y)) < 1e-4 for x, y in zip(p[1:5], s[1:5])):
                k = "1" if int(s[0]) >= SUB_PLATE_MIN_ID else "0"
                break
        out.append(" ".join([k] + p[1:5]))
    return out


SUB_PLATE_MIN_ID = 98  # _darknet.labels: dong 99 tro di la 501..509b (bien phu S.5xx)


def apply(a):
    work = os.path.join(a.data, "relabel", f"{a.split}_{a.prefix}{a.suffix}")
    lbl_dir = os.path.join(a.data, "labels", a.split)
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M")
    bak = os.path.join(a.data, f"labels_backup_{stamp}", a.split)
    os.makedirs(bak, exist_ok=True)
    for t in glob.glob(os.path.join(lbl_dir, f"{a.prefix}_*.txt")):  # chi sao luu file cua nguon nay
        shutil.copy2(t, bak)
    n, cnt = 0, [0, 0]
    for t in glob.glob(os.path.join(work, f"{a.prefix}_*.txt")):
        rows = []
        for l in open(t, encoding="utf-8"):
            p = l.split()
            if len(p) < 5:
                continue
            k = int(p[0])
            if k not in (0, 1):
                raise SystemExit(f"{t}: lop {k} khong hop le (chi 0=bien_bao, 1=bien_phu)")
            cnt[k] += 1
            rows.append(" ".join(p[:5]))
        # anh tung bi tach ra (_tam_loai_vong1) nay da sua xong -> dua anh ve lai images/<split>
        for ext in (".jpg", ".png", ".jpeg"):
            wi = t[:-4] + ext
            di = os.path.join(a.data, "images", a.split, os.path.basename(wi))
            if os.path.exists(wi) and not os.path.exists(di):
                shutil.copy2(wi, di)
        with open(os.path.join(lbl_dir, os.path.basename(t)), "w", encoding="utf-8") as f:
            f.write("\n".join(rows) + ("\n" if rows else ""))
        n += 1
    for c in glob.glob(os.path.join(a.data, "labels", "*.cache")):
        os.remove(c)
    y = os.path.join(a.data, "data.yaml")
    with open(y, "w", encoding="utf-8") as f:
        f.write('path: .\ntrain: images/train\nval: images/val\ntest: images/test\nnc: 2\nnames: ["bien_bao", "bien_phu"]\n')
    print(f"Da ghi {n} file nhan vao {lbl_dir} (bien_bao={cnt[0]}, bien_phu={cnt[1]}). Ban sao luu: {bak}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["prepare", "apply"])
    ap.add_argument("--data", required=True)
    ap.add_argument("--split", required=True, choices=["train", "val", "test"])
    ap.add_argument("--prefix", default="maitam", choices=["maitam", "bienbao"])
    ap.add_argument("--min-conf", type=float, default=0.25)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--suffix", default="", help="hau to ten thu muc lam viec, vd. _sua_tay")
    ap.add_argument("--bienbao-src", default="D:/20261/DATA_ML/bienbao.v6-v7.5.darknet")
    a = ap.parse_args()
    prepare(a) if a.cmd == "prepare" else apply(a)
