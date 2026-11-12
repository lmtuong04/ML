import os
import csv
import json
import glob
from PIL import Image, ImageDraw, ImageFont
from ultralytics import YOLO

# === Cấu hình ===
DETECTOR_PATH = 'models/detector/best.pt'
CLASSIFIER_PATH = 'models/classifier/best.pt'
CLASS_NAMES_PATH = 'models/classifier/class_names.json'
VN_NAMES_CSV = 'data/Vietnam Traffic Signs QCVN41/thong_ke_lop.csv'
TEST_DIR = 'tests'
OUTPUT_DIR = 'output/demo_pipeline'
OUTPUT_TEXT = 'output/demo_pipeline.txt'
CONF_THRESHOLD = 0.25

os.makedirs(OUTPUT_DIR, exist_ok=True)

# === Load class names ===
with open(CLASS_NAMES_PATH, 'r', encoding='utf-8') as f:
    class_names = json.load(f)
print(f"Loaded {len(class_names)} class names")

# === Load tên tiếng Việt ===
vn_names = {}
if os.path.exists(VN_NAMES_CSV):
    with open(VN_NAMES_CSV, 'r', encoding='utf-8-sig') as f:
        reader = csv.DictReader(f)
        for row in reader:
            vn_names[row['ma_bien'].strip()] = row['ten_bien'].strip()
    print(f"Loaded {len(vn_names)} Vietnamese sign names")

def get_vn_name(code):
    return vn_names.get(code, '')

# === Load models ===
print(f"\nLoading detector from {DETECTOR_PATH}...")
detector = YOLO(DETECTOR_PATH)
print(f"Loading classifier from {CLASSIFIER_PATH}...")
classifier = YOLO(CLASSIFIER_PATH)
print("Both models loaded!")

# === Tìm ảnh ===
image_files = []
seen = set()
for ext in ['*.jpg', '*.jpeg', '*.png']:
    for f in glob.glob(os.path.join(TEST_DIR, ext)):
        norm = os.path.normcase(f)
        if norm not in seen:
            seen.add(norm)
            image_files.append(f)

if not image_files:
    print(f"No images found in {TEST_DIR}/")
    exit()

print(f"\nFound {len(image_files)} images in {TEST_DIR}/")

# === Màu cho các nhóm biển ===
SIGN_COLORS = {
    'P': (255, 0, 0),       # Cấm - Đỏ
    'W': (255, 165, 0),     # Cảnh báo - Cam
    'R': (0, 0, 255),       # Hiệu lệnh - Xanh dương
    'I': (0, 128, 0),       # Chỉ dẫn - Xanh lá
    'S': (128, 0, 128),     # Biển phụ - Tím
    'DP': (128, 128, 0),    # Biển phụ cấm - Vàng olive
}

def get_color(code):
    prefix = code.split('.')[0] if '.' in code else 'P'
    return SIGN_COLORS.get(prefix, (255, 0, 0))

# === Pipeline: Detect → Crop → Classify ===
all_results = []

for img_path in sorted(image_files):
    filename = os.path.basename(img_path)
    print(f"\n{'='*60}")
    print(f"Processing: {filename}")

    img = Image.open(img_path).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Font
    try:
        font = ImageFont.truetype("arial.ttf", 18)
        font_small = ImageFont.truetype("arial.ttf", 14)
    except OSError:
        font = ImageFont.load_default()
        font_small = font

    # Bước 1: Detect biển báo
    det_results = detector(img_path, conf=CONF_THRESHOLD, classes=[0])

    img_result = {
        'filename': filename,
        'signs': []
    }

    num_signs = 0
    for r in det_results:
        if len(r.boxes) == 0:
            print("  No signs detected")
            continue

        print(f"  Detected {len(r.boxes)} sign(s)")

        for i, box in enumerate(r.boxes):
            det_conf = float(box.conf[0])
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            x1, y1, x2, y2 = int(x1), int(y1), int(x2), int(y2)

            # Bước 2: Crop vùng biển báo
            crop = img.crop((x1, y1, x2, y2))

            # Bước 3: Classify biển báo đã crop
            cls_results = classifier(crop)

            sign_info = {
                'index': num_signs + 1,
                'bbox': [x1, y1, x2, y2],
                'det_conf': det_conf,
                'predictions': []
            }

            for cr in cls_results:
                probs = cr.probs
                top5_indices = probs.top5
                top5_confs = probs.top5conf.tolist()

                for idx, conf in zip(top5_indices, top5_confs):
                    code = class_names.get(str(idx), f"class_{idx}")
                    vn_name = get_vn_name(code)
                    sign_info['predictions'].append({
                        'class': code,
                        'vn_name': vn_name,
                        'confidence': conf
                    })

            num_signs += 1
            img_result['signs'].append(sign_info)

            # Vẽ bounding box + label
            top1 = sign_info['predictions'][0] if sign_info['predictions'] else None
            if top1:
                code = top1['class']
                vn = top1['vn_name']
                conf = top1['confidence']
                color = get_color(code)

                label = f"{code} - {vn}" if vn else code
                text = f"#{num_signs}: {label} ({conf:.0%})"

                print(f"  Sign #{num_signs}: {label} ({conf:.2%}) | det={det_conf:.2%}")

                # Vẽ box
                draw.rectangle([x1, y1, x2, y2], outline=color, width=3)

                # Vẽ label phía trên box
                tbbox = draw.textbbox((x1, y1 - 20), text, font=font_small)
                draw.rectangle([tbbox[0]-1, tbbox[1]-1, tbbox[2]+1, tbbox[3]+1],
                               fill=color)
                draw.text((x1, y1 - 20), text, fill='white', font=font_small)

    all_results.append(img_result)

    # Lưu ảnh
    output_path = os.path.join(OUTPUT_DIR, filename)
    img.save(output_path)
    print(f"  Saved: {output_path}")

# === Lưu report ===
with open(OUTPUT_TEXT, 'w', encoding='utf-8') as f:
    f.write("=" * 90 + "\n")
    f.write("TRAFFIC SIGN DETECTION + CLASSIFICATION PIPELINE\n")
    f.write(f"Detector: {DETECTOR_PATH}\n")
    f.write(f"Classifier: {CLASSIFIER_PATH}\n")
    f.write(f"Total images: {len(all_results)}\n")
    total_signs = sum(len(r['signs']) for r in all_results)
    f.write(f"Total signs detected: {total_signs}\n")
    f.write("=" * 90 + "\n\n")

    for result in all_results:
        f.write(f"File: {result['filename']}\n")
        if not result['signs']:
            f.write("  No signs detected\n")
        else:
            f.write(f"  Detected {len(result['signs'])} sign(s):\n\n")
            for sign in result['signs']:
                x1, y1, x2, y2 = sign['bbox']
                f.write(f"  Sign #{sign['index']} | BBox: [{x1}, {y1}, {x2}, {y2}] | "
                        f"Detection conf: {sign['det_conf']:.4f}\n")
                f.write(f"    Top 5 classifications:\n")
                for i, pred in enumerate(sign['predictions'][:5]):
                    marker = " <<< BEST" if i == 0 else ""
                    label = f"{pred['class']} - {pred['vn_name']}" if pred['vn_name'] else pred['class']
                    f.write(f"      #{i+1}: {label} "
                            f"(confidence: {pred['confidence']:.4f}){marker}\n")
                f.write("\n")
        f.write("-" * 90 + "\n")

print(f"\nDone! Results saved to:")
print(f"  Images: {OUTPUT_DIR}/")
print(f"  Report: {OUTPUT_TEXT}")
