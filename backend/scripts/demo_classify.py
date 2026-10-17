import os
import csv
import json
import glob
from PIL import Image, ImageDraw, ImageFont
from ultralytics import YOLO

# Cấu hình
MODEL_PATH = 'models/classifier/best.pt'
CLASS_NAMES_PATH = 'models/classifier/class_names.json'
VN_NAMES_CSV = 'data/Vietnam Traffic Signs QCVN41/thong_ke_lop.csv'
TEST_DIR = 'tests'
OUTPUT_DIR = 'output/demo_classify'
OUTPUT_TEXT = 'output/demo_classify.txt'

os.makedirs(OUTPUT_DIR, exist_ok=True)

# Load class names
with open(CLASS_NAMES_PATH, 'r', encoding='utf-8') as f:
    class_names = json.load(f)
print(f"Loaded {len(class_names)} classes")

# Load tên tiếng Việt từ thong_ke_lop.csv (ma_bien → ten_bien)
vn_names = {}
if os.path.exists(VN_NAMES_CSV):
    with open(VN_NAMES_CSV, 'r', encoding='utf-8-sig') as f:
        reader = csv.DictReader(f)
        for row in reader:
            vn_names[row['ma_bien'].strip()] = row['ten_bien'].strip()
    print(f"Loaded {len(vn_names)} Vietnamese sign names")

def get_vn_name(code):
    """Lấy tên tiếng Việt từ mã biển báo. VD: I.439 → Tên cầu"""
    return vn_names.get(code, '')

# Load model
print(f"Loading model from {MODEL_PATH}...")
model = YOLO(MODEL_PATH)
print("Model loaded!")

# Tìm ảnh trong tests
image_extensions = ['*.jpg', '*.jpeg', '*.png']
image_files = []
seen = set()
for ext in image_extensions:
    for f in glob.glob(os.path.join(TEST_DIR, ext)):
        norm = os.path.normcase(f)
        if norm not in seen:
            seen.add(norm)
            image_files.append(f)

if not image_files:
    print(f"No images found in {TEST_DIR}/")
    exit()

print(f"\nFound {len(image_files)} images in {TEST_DIR}/")

all_results = []

for img_path in sorted(image_files):
    filename = os.path.basename(img_path)
    print(f"\nClassifying: {filename}")

    # Predict
    results = model(img_path)

    img_result = {
        'filename': filename,
        'predictions': []
    }

    for r in results:
        probs = r.probs
        # Top 5 predictions
        top5_indices = probs.top5
        top5_confs = probs.top5conf.tolist()

        print(f"  Top 5 predictions:")
        for idx, conf in zip(top5_indices, top5_confs):
            class_name = class_names.get(str(idx), f"class_{idx}")
            vn_name = get_vn_name(class_name)
            img_result['predictions'].append({
                'class_id': idx,
                'class': class_name,
                'vn_name': vn_name,
                'confidence': conf
            })
            print(f"    - {class_name} ({vn_name}): {conf:.4f}")

    all_results.append(img_result)

    # Vẽ kết quả lên ảnh
    img = Image.open(img_path).convert("RGB")
    draw = ImageDraw.Draw(img)

    # Font
    try:
        font = ImageFont.truetype("arial.ttf", 20)
        font_small = ImageFont.truetype("arial.ttf", 16)
    except OSError:
        font = ImageFont.load_default()
        font_small = font

    # Vẽ nền cho text
    top_pred = img_result['predictions'][:5]
    y_offset = 10
    for i, pred in enumerate(top_pred):
        label = f"{pred['class']} - {pred['vn_name']}" if pred['vn_name'] else pred['class']
        text = f"#{i+1}: {label} ({pred['confidence']:.2%})"
        bbox = draw.textbbox((10, y_offset), text, font=font_small)
        # Vẽ nền
        draw.rectangle([bbox[0]-2, bbox[1]-2, bbox[2]+2, bbox[3]+2],
                       fill='white', outline='black')
        # Màu: xanh cho top1, xám cho còn lại
        color = 'green' if i == 0 else 'gray'
        draw.text((10, y_offset), text, fill=color, font=font_small)
        y_offset += bbox[3] - bbox[1] + 8

    output_path = os.path.join(OUTPUT_DIR, filename)
    img.save(output_path)
    print(f"  Saved: {output_path}")

# Lưu kết quả ra file text
with open(OUTPUT_TEXT, 'w', encoding='utf-8') as f:
    f.write("=" * 80 + "\n")
    f.write("YOLO CLASSIFICATION RESULTS\n")
    f.write(f"Model: {MODEL_PATH}\n")
    f.write(f"Total images: {len(all_results)}\n")
    f.write("=" * 80 + "\n\n")

    for result in all_results:
        f.write(f"File: {result['filename']}\n")
        if result['predictions']:
            f.write(f"  Top 5 predictions:\n")
            for i, pred in enumerate(result['predictions'][:5]):
                marker = " <<< BEST" if i == 0 else ""
                label = f"{pred['class']} - {pred['vn_name']}" if pred['vn_name'] else pred['class']
                f.write(f"    #{i+1}: {label} "
                        f"(confidence: {pred['confidence']:.4f}){marker}\n")
        f.write("\n" + "-" * 80 + "\n")

print(f"\nDone! Results saved to:")
print(f"  Images: {OUTPUT_DIR}/")
print(f"  Report: {OUTPUT_TEXT}")
