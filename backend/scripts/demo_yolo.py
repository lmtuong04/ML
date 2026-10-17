"""Demo 2 giai đoạn: YOLO dò biển -> SignNet phân loại -> cảnh báo tiếng Việt.

Cần 2 file trọng số tải từ Kaggle: yolo_best.pt (dò biển) và best.pt (phân loại).
Ví dụ:
  python demo_yolo.py --source duong.jpg --save kq.jpg
  python demo_yolo.py --source video.mp4 --save kq.mp4
  python demo_yolo.py --source 0 --speak          # webcam
Nhấn Q để thoát. Nếu chạy chậm trên CPU, giảm --imgsz 960 hoặc 640.
"""
import argparse
import time

import cv2
import torch
from ultralytics import YOLO

from demo import Classifier, Alerter, put_text, LEVEL_COLOR
from sign_info import SIGN_INFO


def detect(yolo, frame, imgsz, conf, pad=0.1):
    res = yolo.predict(frame, imgsz=imgsz, conf=conf, verbose=False)[0]
    H, W = frame.shape[:2]
    boxes = []
    for x1, y1, x2, y2 in res.boxes.xyxy.cpu().numpy():
        p = int(pad * max(x2 - x1, y2 - y1))
        b = (max(0, int(x1) - p), max(0, int(y1) - p), min(W, int(x2) + p), min(H, int(y2) + p))
        if b[2] - b[0] >= 8 and b[3] - b[1] >= 8:
            boxes.append(b)
    return boxes


def process(frame, yolo, clf, alerter, a):
    boxes = detect(yolo, frame, a.imgsz, a.det_conf)
    results = clf.predict(frame, boxes)
    kept = []
    for box, (cid, conf) in zip(boxes, results):
        if conf < a.min_conf:
            continue
        kept.append(cid)
        color = LEVEL_COLOR[SIGN_INFO[cid][2]]
        x1, y1, x2, y2 = box
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        frame = put_text(frame, f"{SIGN_INFO[cid][0]} ({conf:.0%})", (x1, max(0, y1 - 28)), size=18, bg=color)
    active = alerter.update(kept)
    if active:
        cid = active[0]
        cv2.rectangle(frame, (0, 0), (frame.shape[1], 46), LEVEL_COLOR[SIGN_INFO[cid][2]], -1)
        frame = put_text(frame, f"CẢNH BÁO: {SIGN_INFO[cid][1]}", (10, 8), size=26)
    return frame


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--yolo", default="yolo_best.pt")
    ap.add_argument("--weights", default="best.pt", help="bộ phân loại SignNet")
    ap.add_argument("--source", required=True, help="ảnh / video / 0 (webcam)")
    ap.add_argument("--imgsz", type=int, default=1280)
    ap.add_argument("--det-conf", type=float, default=0.25, help="ngưỡng tin cậy của bước dò")
    ap.add_argument("--min-conf", type=float, default=0.80, help="ngưỡng tin cậy của bước phân loại")
    ap.add_argument("--save", default=None)
    ap.add_argument("--no-show", action="store_true")
    ap.add_argument("--speak", action="store_true")
    a = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    yolo = YOLO(a.yolo)
    clf = Classifier(a.weights, device)

    if a.source.lower().endswith((".jpg", ".jpeg", ".png", ".bmp", ".webp")):
        frame = cv2.imread(a.source)
        if frame is None:
            raise SystemExit(f"Không đọc được ảnh: {a.source}")
        out = process(frame, yolo, clf, Alerter(min_votes=1, speak=a.speak), a)
        if a.save:
            cv2.imwrite(a.save, out)
            print("Đã lưu:", a.save)
        if not a.no_show:
            cv2.imshow("Traffic sign (YOLO)", out)
            cv2.waitKey(0)
        return

    cap = cv2.VideoCapture(int(a.source) if a.source.isdigit() else a.source)
    if not cap.isOpened():
        raise SystemExit(f"Không mở được nguồn: {a.source}")
    alerter, writer = Alerter(speak=a.speak), None
    t_prev, fps = time.time(), 0.0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        frame = process(frame, yolo, clf, alerter, a)
        now = time.time()
        fps = 0.9 * fps + 0.1 * (1 / max(now - t_prev, 1e-6))
        t_prev = now
        frame = put_text(frame, f"FPS: {fps:.1f}", (10, frame.shape[0] - 32), size=18, bg=(0, 0, 0))
        if a.save:
            if writer is None:
                h, w = frame.shape[:2]
                writer = cv2.VideoWriter(a.save, cv2.VideoWriter_fourcc(*"mp4v"), 25, (w, h))
            writer.write(frame)
        if not a.no_show:
            cv2.imshow("Traffic sign (YOLO)", frame)
            if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q")):
                break
    cap.release()
    if writer:
        writer.release()
        print("Đã lưu:", a.save)
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
