"""Nhận diện biển báo trên ảnh / video đường phố: detector tìm biển -> classifier gán mã QCVN 41.

Cách dùng:
    python detect_street.py tests/                 # cả thư mục ảnh
    python detect_street.py tests/anh-1-5139.jpg   # một ảnh
    python detect_street.py duong_pho.mp4          # video (xuất video có khung)
"""
import os
import csv
import sys
import glob
import json
from PIL import Image, ImageDraw, ImageFont
from ultralytics import YOLO

# Cấu hình
DETECTOR_PATH = 'models/detector/best.pt'       # từ train_detector_pipeline_kaggle.ipynb
CLASSIFIER_PATH = 'models/classifier/best.pt'   # từ train_yolov8_kaggle.ipynb
VN_NAMES_CSV = 'data/Vietnam Traffic Signs QCVN41/thong_ke_lop.csv'
OUTPUT_DIR = 'output/detect_street'
DET_IMG_SIZE = 960     # trùng IMG_SIZE lúc train detector
CLS_IMG_SIZE = 160     # trùng IMG_SIZE lúc train classifier
DET_CONF = 0.25        # ngưỡng tin cậy của detector
CLS_MIN_CONF = 0.5     # classifier kém chắc chắn hơn ngưỡng này -> "không rõ"
CROP_PAD = 0.12        # nới khung khi cắt biển (giống lúc tạo dataset phân loại)
IMAGE_EXT = ('.jpg', '.jpeg', '.png', '.bmp', '.webp')
VIDEO_EXT = ('.mp4', '.avi', '.mov', '.mkv')

# Tên tiếng Việt của mã biển (ma_bien -> ten_bien)
vn_names = {}
if os.path.exists(VN_NAMES_CSV):
    with open(VN_NAMES_CSV, 'r', encoding='utf-8-sig') as f:
        for row in csv.DictReader(f):
            vn_names[row['ma_bien'].strip()] = row['ten_bien'].strip()

try:
    font = ImageFont.truetype("arial.ttf", 16)
except OSError:
    font = ImageFont.load_default()

print(f"Loading detector: {DETECTOR_PATH}")
detector = YOLO(DETECTOR_PATH)
print(f"Loading classifier: {CLASSIFIER_PATH}")
classifier = YOLO(CLASSIFIER_PATH)


def crop_pad(img, xyxy, pad=CROP_PAD):
    x1, y1, x2, y2 = xyxy
    w, h = x2 - x1, y2 - y1
    return img.crop((max(0, x1 - w * pad), max(0, y1 - h * pad),
                     min(img.width, x2 + w * pad), min(img.height, y2 + h * pad)))


def recognize(img):
    """Trả về danh sách biển: khung, mã QCVN, tên tiếng Việt, độ tin cậy."""
    det = detector.predict(img, imgsz=DET_IMG_SIZE, conf=DET_CONF, classes=[0], verbose=False)[0]
    boxes = det.boxes.xyxy.cpu().numpy().tolist()
    if not boxes:
        return []
    crops = [crop_pad(img, b) for b in boxes]
    cls_results = classifier.predict(crops, imgsz=CLS_IMG_SIZE, verbose=False)
    signs = []
    for b, d_conf, r in zip(boxes, det.boxes.conf.tolist(), cls_results):
        code = classifier.names[int(r.probs.top1)]
        c_conf = float(r.probs.top1conf)
        if c_conf < CLS_MIN_CONF:
            code = 'khong_ro'
        signs.append({'xyxy': [round(v, 1) for v in b], 'code': code, 'vn_name': vn_names.get(code, ''),
                      'det_conf': round(d_conf, 3), 'cls_conf': round(c_conf, 3)})
    return signs


def draw(img, signs):
    out = img.copy()
    d = ImageDraw.Draw(out)
    for s in signs:
        x1, y1, x2, y2 = s['xyxy']
        color = 'gray' if s['code'] == 'khong_ro' else 'lime'
        d.rectangle([x1, y1, x2, y2], outline=color, width=3)
        label = f"{s['code']} {s['cls_conf']:.0%}"
        tb = d.textbbox((x1, y1), label, font=font)
        ty = y1 - (tb[3] - tb[1]) - 6 if y1 > 24 else y2 + 2
        d.rectangle([x1, ty, x1 + tb[2] - tb[0] + 6, ty + tb[3] - tb[1] + 4], fill=color)
        d.text((x1 + 3, ty), label, fill='black', font=font)
    return out


def run_images(paths):
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    rows = []
    for p in paths:
        img = Image.open(p).convert('RGB')
        signs = recognize(img)
        name = os.path.basename(p)
        draw(img, signs).save(os.path.join(OUTPUT_DIR, name))
        print(f"{name}: {len(signs)} biển")
        for s in signs:
            print(f"    {s['code']:14s} {s['vn_name']}  (detector {s['det_conf']:.2f}, classifier {s['cls_conf']:.2f})")
            rows.append([name, s['code'], s['vn_name'], *s['xyxy'], s['det_conf'], s['cls_conf']])
    with open(os.path.join(OUTPUT_DIR, 'ket_qua.csv'), 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(['file', 'ma_bien', 'ten_bien', 'x1', 'y1', 'x2', 'y2', 'det_conf', 'cls_conf'])
        w.writerows(rows)
    print(f"\nĐã lưu ảnh có khung và ket_qua.csv vào {OUTPUT_DIR}/")


def run_video(path):
    import cv2
    import numpy as np
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    out_path = os.path.join(OUTPUT_DIR, os.path.splitext(os.path.basename(path))[0] + '_ket_qua.mp4')
    writer = cv2.VideoWriter(out_path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (w, h))
    seen = {}
    n = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        img = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        signs = recognize(img)
        for s in signs:
            if s['code'] != 'khong_ro':
                seen[s['code']] = seen.get(s['code'], 0) + 1
        writer.write(cv2.cvtColor(np.array(draw(img, signs)), cv2.COLOR_RGB2BGR))
        n += 1
        if n % 50 == 0:
            print(f"  {n} khung hình...")
    cap.release()
    writer.release()
    print(f"\nĐã xử lý {n} khung hình -> {out_path}")
    print("Các biển xuất hiện (số khung hình):")
    for code, c in sorted(seen.items(), key=lambda x: -x[1]):
        print(f"    {code:14s} {vn_names.get(code, '')}: {c}")


if __name__ == '__main__':
    src = sys.argv[1] if len(sys.argv) > 1 else 'tests'
    if os.path.isdir(src):
        files = sorted(f for f in glob.glob(os.path.join(src, '*')) if f.lower().endswith(IMAGE_EXT))
        run_images(files)
    elif src.lower().endswith(VIDEO_EXT):
        run_video(src)
    else:
        run_images([src])
