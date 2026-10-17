# Hệ thống nhận diện biển báo giao thông và cảnh báo cho người lái xe

## Cấu trúc toàn bộ dự án
| File | Vai trò |
|---|---|
| `train_gtsrb_kaggle.ipynb` / `train_gtsrb.py` | Huấn luyện bộ phân loại 43 loại biển (GTSRB) trên Kaggle, xuất `best.pt` |
| `train_yolo_gtsdb_kaggle.ipynb` / `train_yolo_gtsdb.py` | Huấn luyện YOLOv8 dò biển (GTSDB) trên Kaggle, xuất `yolo_best.pt` |
| `sign_info.py` | Tên biển và nội dung cảnh báo tiếng Việt |
| `demo.py` | Demo bản cơ bản: dò biển bằng màu sắc + phân loại |
| `demo_yolo.py` | Demo nâng cấp: YOLO dò biển + phân loại + cảnh báo |
| `requirements.txt` | Thư viện cần cài trên máy cá nhân |
| `README.md`, `README_YOLO.md` | Hướng dẫn chạy |

Thứ tự thực hiện: (1) huấn luyện bộ phân loại -> (2) chạy `demo.py` thử -> (3) huấn luyện YOLO (xem `README_YOLO.md`) -> (4) chạy `demo_yolo.py`.

## Phần 1. Huấn luyện trên Kaggle
1. Vào kaggle.com, đăng nhập, xác minh số điện thoại (Settings -> Phone verification).
2. Bấm **Create -> New Notebook**.
3. **File -> Import Notebook**, tải `train_gtsrb_kaggle.ipynb` lên.
4. Bên phải, bấm **Add Input**, tìm `gtsrb-german-traffic-sign` (tác giả meowmeowmeowmeowmeow) và Add.
5. **Session options -> Accelerator**: chọn **GPU P100** (hoặc T4).
6. Bấm **Run All**. Huấn luyện 30 epoch thường mất vài phút đến khoảng 15 phút.
7. Kết quả nằm ở tab **Output**: `best.pt`, `test_report.txt`, `training_curves.png`, `confusion_matrix.png`, `history.json`. Tải `best.pt` về máy.
   Để chạy nền: **Save Version -> Save & Run All (Commit)**.

Nếu lỗi "Không thấy Train.csv": kiểm tra đã Add Input đúng dataset chưa.

## Phần 2. Chạy demo trên máy cá nhân
```bash
pip install -r requirements.txt
# Đặt best.pt cùng thư mục với demo.py
```
- Ảnh chỉ có một biển (ví dụ lấy từ thư mục Test của dataset):
  `python demo.py --weights best.pt --source Test/00001.png --crop`
- Ảnh đường phố (tự dò biển bằng màu đỏ/xanh):
  `python demo.py --weights best.pt --source duong.jpg --save ket_qua.jpg`
- Video: `python demo.py --weights best.pt --source video.mp4 --save ket_qua.mp4`
- Webcam + đọc cảnh báo: `python demo.py --weights best.pt --source 0 --speak`

Nhấn **Q** để thoát. Chỉnh `--min-conf` (mặc định 0.85) để lọc kết quả kém tin cậy.

## Hạn chế cần ghi trong báo cáo
- GTSRB là biển báo Đức: một số biển khác biển Việt Nam. Muốn sát thực tế Việt Nam cần dữ liệu biển báo Việt Nam.
- Bước dò biển bằng màu sắc (HSV) đơn giản, dễ nhầm với vật thể đỏ/xanh và yếu khi thiếu sáng. Hướng nâng cấp: thay bằng YOLOv8 huấn luyện trên GTSDB hoặc dataset biển báo Việt Nam, giữ nguyên bộ phân loại và module cảnh báo.
