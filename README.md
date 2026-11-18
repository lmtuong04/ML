# Nhận diện biển báo giao thông Việt Nam

Web React/TypeScript + FastAPI dùng pipeline YOLO detector → classifier 187 mã biển → tên/cảnh báo tiếng Việt. Có upload ảnh, camera, lịch sử cục bộ, sáng/tối và trang giới thiệu. Kết quả chỉ hỗ trợ tham khảo.

## 1. Môi trường và tải source

Môi trường kiểm chứng: **Windows x64, Python 3.13.7, Node 24.22.1, npm 11.19.1, Edge**. CPU đủ chạy, không bắt buộc CUDA. Cài Git, Python và Node trước; lần cài dependencies cần Internet và dung lượng cho PyTorch/model. Node hỗ trợ theo package.json: `^22.22.2 || >=24.15.0`.

```powershell
git clone https://github.com/lmtuong04/ML.git
cd ML
```

Nếu nhận bản review, checkout branch/commit người bàn giao cung cấp. Các lệnh dưới đây bắt đầu từ gốc repo `ML` trừ khi ghi khác. Không cần kích hoạt venv hoặc đổi ExecutionPolicy.

## 2. Backend — terminal 1

```powershell
py -3.13 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-runtime.txt -c backend/constraints-windows-py313.txt
backend/.venv/Scripts/python.exe -m pip check
backend/.venv/Scripts/python.exe -m uvicorn app:app --app-dir backend/src --host 127.0.0.1 --port 8000
```

Đợi `Application startup complete`. Mở http://127.0.0.1:8000/health: cần `model_loaded: true`. API docs: http://127.0.0.1:8000/docs. `tts_loaded: false` không ngăn nhận diện hoạt động.

Weights có sẵn trong Git, không cần train lại:

| File | Công dụng |
| --- | --- |
| backend/models/detector/best.pt | Phát hiện biển |
| backend/models/classifier/best.pt | Phân loại |
| backend/models/classifier/class_names.json | Mapping mã biển |
| backend/models/tts/vi_VN-vais1000-medium.onnx và .onnx.json | Giọng đọc server tuỳ chọn |

API dùng PT; ONNX detector/classifier không bắt buộc. CSV trong `backend/data/Vietnam Traffic Signs QCVN41/thong_ke_lop.csv` bổ sung tên nếu có; backend cũng có bảng tên trong source.

### TTS tuỳ chọn

Trình duyệt ưu tiên voice tiếng Việt có sẵn. Để dùng giọng Piper từ server, dừng backend, cài rồi chạy lại:

```powershell
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-tts.txt
```

Kiểm tra `tts_loaded: true` và `/tts?text=Xin%20chao`. Nếu thiếu Piper/model, nhận diện vẫn chạy; frontend có tiếng báo và nội dung chữ. Bộ TTS cài thêm chưa khoá phiên bản và không thuộc bộ runtime CPU đã kiểm chứng. Loa và giọng đọc cần kiểm tra trên máy sử dụng.

## 3. Frontend — terminal 2

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

Mở **http://localhost:5173**, giữ backend chạy. Khi trạng thái sẵn sàng, chọn `backend/tests/anh-1-5139.jpg`, bấm Nhận diện, xem bbox/bảng. Sang Lịch sử, reload để xem lại.

Dùng `npm.cmd` tránh PowerShell chặn npm.ps1; trên CMD/bash có thể dùng `npm`. Chỉ copy env lần đầu, không ghi đè cấu hình cá nhân nếu đã có.

### Cấu hình

`frontend/.env` (không commit):

```dotenv
VITE_API_BASE=/api
VITE_BACKEND_URL=http://127.0.0.1:8000
```

- `VITE_API_BASE`: URL client gọi API, không có dấu `/` cuối. `/api` dùng proxy; hoặc URL tuyệt đối tới backend. Giá trị nhúng vào bản build.
- `VITE_BACKEND_URL`: đích proxy Vite dev/preview; backend không có tiền tố `/api`. Đọc từ `.env`, `.env.local`, `.env.[mode]`; environment tiến trình ưu tiên cao hơn.
- Đổi env thì restart Vite; đổi API base cho dist phải build lại. Không đặt secrets trong biến `VITE_*`.
- Đổi backend sang 8017: chạy uvicorn `--port 8017`, sửa backend URL tương ứng.

Lịch sử giữ 30 lần nhận diện ảnh gần nhất trong IndexedDB, không lưu frame camera hay đồng bộ thiết bị. `localhost`, `127.0.0.1`, cổng 5173 và 4173 là các origin khác nhau, có dữ liệu riêng. Đợi lưu xong trước khi đóng trang; chặn storage hoặc xoá site data có thể làm mất lịch sử.

## 4. T12 — Test và build

Trong `frontend/`:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

Test chạy một lần rồi thoát; build kiểm tra TypeScript và tạo `frontend/dist`. Preview: **http://localhost:4173**, vẫn cần backend chạy. Dev/preview báo lỗi nếu cổng bị chiếm thay vì âm thầm đổi cổng.

Backend tests, từ gốc repo:

```powershell
backend/.venv/Scripts/python.exe -m unittest discover -s backend/tests -p "test_*.py" -v
```

Tests concurrency mock pipeline, không suy luận model. Browser smoke cần backend và preview đang chạy; terminal thứ ba:

```powershell
cd frontend
npm.cmd run test:smoke
```

Script chạy Edge headless bằng profile tạm, upload ảnh thật, kiểm tra API/model, IndexedDB sau F5, theme, xoá lịch sử, route trực tiếp, bàn phím và viewport 1280/390/320 px. Không mở webcam vật lý. Evidence/screenshot nằm trong `frontend/test-results/release/` (gitignored).

Có thể đặt environment tiến trình `BROWSER_PATH` tới Chromium/Edge, `APP_URL` (mặc định http://127.0.0.1:4173), `CDP_PORT` (9250). Đây không phải biến `.env` Vite.

CI `.github/workflows/frontend.yml`: cài sạch → test → lint → build và lưu dist artifact trên push/PR. Browser smoke với model chạy riêng.

## 5. Đóng gói và hosting

Bàn giao source, lockfile npm, requirements/constraints, model và README. Không đóng gói `.venv`, `node_modules`, `.env` cá nhân hoặc dữ liệu trình duyệt. `dist` chỉ chứa frontend; backend/model phải chạy riêng.

Demo local dùng API + preview như trên. Với static hosting:

1. Build với API base HTTPS hoặc reverse proxy `/api/*` tới backend, bỏ tiền tố `/api`.
2. SPA fallback về index.html cho `/history`, `/about`, `/camera`; assets không tồn tại nên trả 404.
3. `VITE_BACKEND_URL` chỉ cấu hình Vite; không tự tạo reverse proxy trên hosting khác.
4. Camera ngoài localhost cần HTTPS; tránh frontend HTTPS gọi backend HTTP.

Không bắt buộc Docker để chạy hệ thống. Chưa cung cấp bản hosting triển khai sẵn.

## 6. API và kiểm tra nhanh

| Method | Endpoint | Kết quả |
| --- | --- | --- |
| GET | /health | model_loaded, tts_loaded |
| POST | /predict | Multipart field file → JSON signs/bbox |
| POST | /predict/image | JPEG có kết quả |
| GET | /tts?text=... | WAV nếu TTS sẵn sàng |

Từ gốc repo:

```powershell
curl.exe http://127.0.0.1:8000/health
curl.exe -X POST http://127.0.0.1:8000/predict -F "file=@backend/tests/anh-1-5139.jpg"
```

Kết quả dự đoán có thể đổi khi weights thay đổi; không dùng mã biển cụ thể của báo cáo cũ làm kiểm tra API sống.

## 7. Troubleshooting

| Vấn đề | Cách xử lý |
| --- | --- |
| npm.ps1 bị chặn | Dùng npm.cmd |
| Sai Node/Python | Kiểm tra node --version, py -3.13 --version; dùng bản 64-bit đã kiểm chứng |
| Không có wheel | Dùng Windows/Python đã thử; constraints Windows không đảm bảo cho mọi OS |
| Model không load | Kiểm tra ba file PT/JSON, đúng venv và pip check |
| Frontend offline | Kiểm tra health, terminal API, URL/cổng trong env; restart Vite |
| Cổng bận | Dừng server cũ hoặc đổi cổng và cấu hình tương ứng |
| HTTP 503 | Model bận; dừng camera/tab khác rồi thử lại |
| Camera lỗi | Localhost/HTTPS, cấp quyền, đóng ứng dụng khác đang giữ camera |
| Không có tiếng | Thử âm thanh, kiểm tra mute/loa/voice Việt; tts_loaded nếu dùng Piper |
| Lịch sử trống | Dùng đúng origin; không chặn IndexedDB/xoá site data; đợi lưu xong |
| Route hosting 404 | Cấu hình SPA fallback |

## 8. Cấu trúc và tài liệu

- `backend/src/`: FastAPI, pipeline, tên/lời khuyên tiếng Việt.
- `backend/models/`, `backend/tests/`: model, ảnh mẫu, tests.
- `backend/requirements-runtime.txt`, `constraints-windows-py313.txt`: cài web đã kiểm chứng.
- `backend/requirements-tts.txt`: phần giọng đọc tuỳ chọn.
- `backend/scripts/`, `backend/notebooks/`, `backend/data/`: nghiên cứu/demo/train, không cần train để chạy web.
- `frontend/src/`: React và unit tests; `frontend/scripts/`: browser smoke.
- `.github/workflows/`: CI.

`backend/src/requirements.txt` là dependencies nghiên cứu/demo cũ; quickstart web dùng requirements-runtime. Demo GTSRB 43 lớp cũ không phải web Việt Nam 187 lớp hiện tại.

Xem [report T12/T13](frontend/REPORT-T12-T13.md) để biết phạm vi kiểm chứng và giới hạn.
