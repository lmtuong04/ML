"""Demo nhận diện biển báo + cảnh báo cho người lái xe.

Ví dụ:
  python demo.py --weights best.pt --source anh_bien_bao.png --crop        # ảnh chỉ chứa 1 biển (vd ảnh Test của GTSRB)
  python demo.py --weights best.pt --source anh_duong.jpg                  # ảnh đường phố (tự tìm biển bằng màu sắc)
  python demo.py --weights best.pt --source video.mp4 --save ket_qua.mp4   # video
  python demo.py --weights best.pt --source 0 --speak                      # webcam + đọc cảnh báo
Nhấn Q để thoát khi đang hiển thị cửa sổ.
"""
import argparse
import os
import time
from collections import deque, Counter

import cv2
import numpy as np
import torch
from PIL import Image, ImageDraw, ImageFont

from sign_info import SIGN_INFO

# Mô hình phải trùng với train_gtsrb.py
import torch.nn as nn


def block(cin, cout):
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        nn.Conv2d(cout, cout, 3, padding=1, bias=False), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        nn.MaxPool2d(2),
    )


class SignNet(nn.Module):
    def __init__(self, num_classes=43):
        super().__init__()
        self.features = nn.Sequential(block(3, 32), block(32, 64), block(64, 128))
        self.head = nn.Sequential(nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Dropout(0.3),
                                  nn.Linear(128, num_classes))

    def forward(self, x):
        x = (x - 0.5) / 0.5
        return self.head(self.features(x))


# ---------- Hiển thị tiếng Việt (OpenCV putText không hỗ trợ dấu) ----------
FONT_CANDIDATES = [
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
]
_font_cache = {}


def get_font(size):
    if size not in _font_cache:
        for p in FONT_CANDIDATES:
            if os.path.exists(p):
                _font_cache[size] = ImageFont.truetype(p, size)
                break
        else:
            _font_cache[size] = ImageFont.load_default()
    return _font_cache[size]


def put_text(frame, text, xy, size=22, color=(255, 255, 255), bg=None):
    img = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(img)
    font = get_font(size)
    if bg is not None:
        l, t, r, b = d.textbbox(xy, text, font=font)
        d.rectangle((l - 4, t - 3, r + 4, b + 3), fill=bg)
    d.text(xy, text, font=font, fill=color)
    return cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)


# ---------- Tìm vùng ứng viên biển báo (đỏ / xanh dương) ----------
def find_candidates(frame, min_size=24):
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    red = cv2.inRange(hsv, (0, 100, 70), (10, 255, 255)) | cv2.inRange(hsv, (170, 100, 70), (180, 255, 255))
    blue = cv2.inRange(hsv, (100, 120, 60), (130, 255, 255))
    mask = red | blue
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k, iterations=2)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k)
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    H, W = frame.shape[:2]
    boxes = []
    for c in cnts:
        x, y, w, h = cv2.boundingRect(c)
        if w < min_size or h < min_size or w > W * 0.5 or h > H * 0.5:
            continue
        if not 0.7 <= w / h <= 1.3:
            continue
        if cv2.contourArea(c) / (w * h) < 0.3:
            continue
        pad = int(0.1 * max(w, h))
        boxes.append((max(0, x - pad), max(0, y - pad), min(W, x + w + pad), min(H, y + h + pad)))
    return boxes


class Classifier:
    def __init__(self, weights, device):
        ckpt = torch.load(weights, map_location=device)
        self.size = ckpt.get("img_size", 48)
        self.device = device
        self.model = SignNet(ckpt.get("num_classes", 43)).to(device)
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.eval()

    @torch.no_grad()
    def predict(self, frame, boxes):
        if not boxes:
            return []
        batch = []
        for (x1, y1, x2, y2) in boxes:
            crop = cv2.cvtColor(frame[y1:y2, x1:x2], cv2.COLOR_BGR2RGB)
            crop = cv2.resize(crop, (self.size, self.size), interpolation=cv2.INTER_AREA)
            batch.append(torch.from_numpy(crop).permute(2, 0, 1).float() / 255.0)
        probs = torch.softmax(self.model(torch.stack(batch).to(self.device)), dim=1)
        conf, cls = probs.max(1)
        return list(zip(cls.tolist(), conf.tolist()))


class Alerter:
    """Chỉ cảnh báo khi biển xuất hiện ổn định qua nhiều khung hình, và không lặp lại liên tục."""

    def __init__(self, window=7, min_votes=3, cooldown=4.0, speak=False):
        self.hist = deque(maxlen=window)
        self.min_votes, self.cooldown = min_votes, cooldown
        self.last_alert = {}
        self.active = None  # (class_id, thời điểm)
        self.tts = None
        if speak:
            try:
                import pyttsx3
                self.tts = pyttsx3.init()
            except Exception as e:
                print("Không bật được đọc giọng nói:", e)

    def update(self, class_ids):
        self.hist.append(set(class_ids))
        votes = Counter(c for s in self.hist for c in s)
        now = time.time()
        for cid, v in votes.most_common():
            if v >= self.min_votes and now - self.last_alert.get(cid, 0) > self.cooldown:
                self.last_alert[cid] = now
                self.active = (cid, now)
                print(f"[CẢNH BÁO] {SIGN_INFO[cid][0]}: {SIGN_INFO[cid][1]}")
                if self.tts:
                    self.tts.say(SIGN_INFO[cid][1])
                    self.tts.runAndWait()
                break
        if self.active and now - self.active[1] > 4.0:
            self.active = None
        return self.active


LEVEL_COLOR = {0: (80, 160, 60), 1: (0, 165, 255), 2: (40, 40, 220)}  # BGR


def process(frame, clf, alerter, crop_mode, min_conf):
    H, W = frame.shape[:2]
    boxes = [(0, 0, W, H)] if crop_mode else find_candidates(frame)
    results = clf.predict(frame, boxes)
    kept = []
    for box, (cid, conf) in zip(boxes, results):
        if conf < min_conf:
            continue
        kept.append((box, cid, conf))
        x1, y1, x2, y2 = box
        color = LEVEL_COLOR[SIGN_INFO[cid][2]]
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        frame = put_text(frame, f"{SIGN_INFO[cid][0]} ({conf:.0%})", (x1, max(0, y1 - 28)),
                         size=18, bg=color)
    active = alerter.update([k[1] for k in kept])
    if active:
        cid = active[0]
        color = LEVEL_COLOR[SIGN_INFO[cid][2]]
        cv2.rectangle(frame, (0, 0), (W, 46), color, -1)
        frame = put_text(frame, f"CẢNH BÁO: {SIGN_INFO[cid][1]}", (10, 8), size=26)
    return frame


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--weights", default="best.pt")
    ap.add_argument("--source", required=True, help="đường dẫn ảnh/video hoặc 0 cho webcam")
    ap.add_argument("--crop", action="store_true", help="coi cả ảnh là một biển báo (không dò vùng)")
    ap.add_argument("--min-conf", type=float, default=0.85)
    ap.add_argument("--save", default=None, help="file kết quả (ảnh hoặc mp4)")
    ap.add_argument("--no-show", action="store_true")
    ap.add_argument("--speak", action="store_true", help="đọc cảnh báo bằng giọng nói (cần pyttsx3)")
    a = ap.parse_args()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    clf = Classifier(a.weights, device)
    alerter = Alerter(speak=a.speak, min_votes=1 if a.crop else 3)

    is_image = a.source.lower().endswith((".jpg", ".jpeg", ".png", ".bmp", ".webp"))
    if is_image:
        frame = cv2.imread(a.source)
        if frame is None:
            raise SystemExit(f"Không đọc được ảnh: {a.source}")
        # ảnh đơn: chạy 1 lần là đủ để có cảnh báo
        out = process(frame, clf, alerter, a.crop, a.min_conf)
        if a.save:
            cv2.imwrite(a.save, out)
            print("Đã lưu:", a.save)
        if not a.no_show:
            cv2.imshow("Traffic sign", out)
            cv2.waitKey(0)
        return

    cap = cv2.VideoCapture(int(a.source) if a.source.isdigit() else a.source)
    if not cap.isOpened():
        raise SystemExit(f"Không mở được nguồn: {a.source}")
    writer = None
    t_prev, fps = time.time(), 0.0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        frame = process(frame, clf, alerter, a.crop, a.min_conf)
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
            cv2.imshow("Traffic sign", frame)
            if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q")):
                break
    cap.release()
    if writer:
        writer.release()
        print("Đã lưu:", a.save)
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
