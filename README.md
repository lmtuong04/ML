# Nhận diện biển báo giao thông Việt Nam

Hệ thống nhận diện và cảnh báo biển báo giao thông Việt Nam theo tiêu chuẩn QCVN 41:2019/BGTVT, sử dụng pipeline 2 giai đoạn YOLOv8.

## Pipeline hoạt động

```
Ảnh đầu vào → [Detector YOLOv8] → Phát hiện vùng biển báo
                                         ↓
                                    Crop từng biển
                                         ↓
                              [Classifier YOLOv8-cls] → Phân loại mã biển (187 loại)
                                         ↓
                                 Tra cứu tên + cảnh báo tiếng Việt
                                         ↓
                              Trả kết quả (JSON / ảnh có bbox)
```

- **Detector**: YOLOv8s detect, phát hiện vùng chứa biển báo trong ảnh đường phố
- **Classifier**: YOLOv8s-cls, phân loại 187 loại biển báo (P, W, R, I, S, DP)
- **Cảnh báo**: 3 mức — Thông tin (xanh), Chú ý (cam), Nguy hiểm (đỏ)

## Cấu trúc dự án

```
ML/
├── src/                        # Backend API
│   ├── app.py                  # FastAPI server
│   ├── models.py               # Pipeline Detector → Classifier
│   ├── sign_info_vn.py         # Thông tin 187 biển báo VN + mức cảnh báo
│   └── requirements.txt        # Thư viện cần cài
│
├── models/                     # Trọng số đã huấn luyện
│   ├── detector/
│   │   ├── best.pt             # YOLOv8 detect biển báo
│   │   └── best.onnx
│   └── classifier/
│       ├── best.pt             # YOLOv8 phân loại 187 lớp
│       ├── best.onnx
│       └── class_names.json    # Mapping id → mã biển
│
├── scripts/                    # Script demo
│   ├── demo_pipeline.py        # Demo detect + classify trên ảnh
│   ├── demo_classify.py        # Demo classify only
│   └── detect_street.py        # Detect trên ảnh/video đường phố
│
├── notebooks/                  # Notebook huấn luyện (Kaggle)
│   ├── train_yolov8_kaggle.ipynb           # Train classifier
│   └── train_detector_pipeline_kaggle.ipynb # Train detector
│
├── data/                       # Dataset
│   └── Vietnam Traffic Signs QCVN41/
│       ├── train/ valid/ test/
│       └── thong_ke_lop.csv    # Tên tiếng Việt 187 biển
│
├── tests/                      # Ảnh test
├── output/                     # Kết quả demo
└── ketqua/                     # Kết quả train gốc (backup)
```

## Cài đặt

```bash
pip install -r src/requirements.txt
```

Yêu cầu: Python 3.10+, CUDA (khuyến nghị, không bắt buộc).

## Chạy Backend API

```bash
cd src
uvicorn app:app --host 0.0.0.0 --port 8000
```

Mở trình duyệt: http://localhost:8000/docs để xem API documentation.

### API Endpoints

| Method | Endpoint          | Mô tả                                              |
|--------|-------------------|-----------------------------------------------------|
| GET    | `/`               | Thông tin server                                    |
| GET    | `/health`         | Kiểm tra trạng thái model                          |
| POST   | `/predict`        | Upload ảnh → JSON kết quả nhận diện                |
| POST   | `/predict/image`  | Upload ảnh → Ảnh JPEG có bounding box + cảnh báo   |

### Ví dụ gọi API

**Với curl:**
```bash
# JSON result
curl -X POST http://localhost:8000/predict -F "file=@tests/anh-1-5139.jpg"

# Ảnh có bounding box
curl -X POST http://localhost:8000/predict/image -F "file=@tests/anh-1-5139.jpg" --output result.jpg
```

**Với Python:**
```python
import requests

resp = requests.post(
    "http://localhost:8000/predict",
    files={"file": open("tests/anh-1-5139.jpg", "rb")}
)
data = resp.json()
print(f"Phát hiện {data['total_signs']} biển báo:")
for sign in data["signs"]:
    print(f"  {sign['code']} - {sign['name']} ({sign['confidence']:.0%})")
    print(f"    Cảnh báo: {sign['warning']}")
```

### Ví dụ response `/predict`

```json
{
  "filename": "anh-1-5139.jpg",
  "inference_time_ms": 1149.9,
  "total_signs": 2,
  "has_warning": true,
  "highest_level": 2,
  "highest_level_name": "Nguy hiểm",
  "signs": [
    {
      "sign_id": 1,
      "code": "I.423",
      "name": "Người đi bộ sang ngang",
      "warning": "Chú ý người đi bộ sang đường",
      "level": 1,
      "level_name": "Chú ý",
      "confidence": 1.0,
      "det_confidence": 0.8235,
      "bbox": [710, 486, 807, 587]
    },
    {
      "sign_id": 2,
      "code": "P.131a",
      "name": "Cấm đỗ xe",
      "warning": "Cấm đỗ xe",
      "level": 2,
      "level_name": "Nguy hiểm",
      "confidence": 0.9984,
      "det_confidence": 0.8035,
      "bbox": [710, 380, 806, 483]
    }
  ]
}
```

## Chạy demo (không cần server)

```bash
# Pipeline detect + classify trên folder tests/
cd scripts
python demo_pipeline.py

# Detect trên ảnh/video đường phố
python detect_street.py ../tests/anh-1-5139.jpg
```

## Huấn luyện

Toàn bộ huấn luyện chạy trên Kaggle GPU:

1. **Classifier** — mở `notebooks/train_yolov8_kaggle.ipynb` trên Kaggle, thêm dataset Vietnam Traffic Signs, chọn GPU P100, Run All.
2. **Detector** — mở `notebooks/train_detector_pipeline_kaggle.ipynb`, thêm dataset biển báo detection, chọn GPU P100, Run All.

Kết quả tải về đặt vào `models/classifier/` và `models/detector/`.

## Mức cảnh báo

| Level | Tên          | Màu  | Ví dụ                                    |
|-------|-------------|------|-------------------------------------------|
| 0     | Thông tin   | Xanh | I.408 Nơi đỗ xe, I.428 Cửa hàng xăng dầu |
| 1     | Chú ý       | Cam  | P.127 Tốc độ tối đa, W.245a Đi chậm      |
| 2     | Nguy hiểm   | Đỏ   | P.102 Cấm ngược chiều, R.122 Dừng lại     |

## Công nghệ sử dụng

- **YOLOv8** (Ultralytics) — detection + classification
- **FastAPI** — backend REST API
- **PyTorch** — deep learning framework
- **Pillow / OpenCV** — xử lý ảnh
