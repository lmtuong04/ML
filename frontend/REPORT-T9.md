# Báo cáo T9 — Chế độ Webcam

Ngày: 12/11/2026 (Asia/Bangkok). Nền mã nguồn: main, commit d02becc.

## Kết quả

Đã triển khai T9: mở webcam, tự động nhận diện từng frame, hiển thị bbox và phát cảnh báo âm thanh. Luồng browser → camera stream → JPEG → API/model thật → bbox/bảng/banner → Web Audio đã qua kiểm thử Edge với video giả lập từ ảnh demo. Webcam vật lý, loa thực và chất lượng giọng đọc tiếng Việt vẫn cần xác nhận thủ công trên máy demo; phiên kiểm thử tự động không chứng minh người dùng đã nghe được âm thanh qua loa.

| Tiêu chí | Trạng thái / bằng chứng |
| --- | --- |
| Đưa biển trước webcam, thấy khung | Đã có. E2E camera giả lập nhận I.423 và P.131a, hiển thị 2 bbox |
| Nghe cảnh báo | Đã có tiếng báo Web Audio, thêm lời đọc khi máy có voice tiếng Việt. E2E xác nhận oscillator thật được start sau hai kết quả ổn định; nhánh speech được kiểm tra bằng unit test |
| Giữ biển, không cảnh báo liên tục | Xác nhận 2 frame liên tiếp; cooldown 5 giây theo mã biển; ưu tiên mức nguy hiểm |
| Bảng và banner | Tái sử dụng T8; ảnh demo hiện Chú ý + Nguy hiểm, banner đỏ |
| Dừng / chuyển trang | Dừng track, hủy request/timer, xóa kết quả, dừng âm thanh; kiểm thử hook và browser đạt |
| Mobile | Edge 390×844 và 320×640 không tràn ngang; bbox nằm trong ảnh |

## Cách sử dụng

Tại thư mục gốc repo, mở hai terminal PowerShell:

```powershell
# Terminal 1 — backend (môi trường .venv hiện có)
cd backend/src
../.venv/Scripts/python.exe -m uvicorn app:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2 — frontend
cd frontend
npm.cmd run dev
```

Mở URL Vite in trong terminal, chọn **Camera**:

1. Đợi trạng thái server sẵn sàng.
2. Bấm **Thử âm thanh** và kiểm tra âm lượng máy/tab.
3. Bấm **Bật camera**, cấp quyền camera nếu trình duyệt hỏi.
4. Đưa biển báo rõ nét vào khung, giữ ổn định ít nhất hai lần nhận diện. Xem khung **Nhận diện mới nhất** và nghe cảnh báo.
5. Dùng **Tắt âm thanh** để tắt tiếng; **Dừng camera** để giải phóng webcam.

Camera cần localhost hoặc HTTPS. Không thu microphone (`audio: false`). Khi không có voice tiếng Việt, ứng dụng phát tiếng báo và hiện nội dung bằng chữ. Nút bật/tắt âm thanh dùng aria-pressed; lỗi camera có role alert.

## Thiết kế và hành vi

### Hình ảnh và bbox

- Preview bên trái là video trực tiếp, không mirror để giữ đúng chiều biển báo.
- Khung bên phải là **frame vừa nhận diện**, cập nhật liên tục, với bbox gắn chính xác vào frame đó. Không vẽ tọa độ của frame cũ đè lên video đã chuyển động.
- Mỗi frame được chụp qua canvas, giữ tỷ lệ, cạnh dài tối đa 960 px; JPEG quality 0.9.
- Dùng lại DetectionOverlay của T7; bbox theo phần trăm kích thước frame. Mỗi kết quả có capturedAt riêng, remount overlay để không ghép ảnh cũ với bbox mới.
- Chỉ hiển thị biển có confidence classifier ≥ 0.65 và detector ≥ 0.35. Ngưỡng này chỉ áp dụng cho webcam; hành vi nhận diện ảnh T7/T8 không đổi.
- Banner, số biển và mức cao nhất tính lại từ danh sách đã lọc. Nếu không có biển đủ tin cậy, bảng trống và banner trung tính.

### Lập lịch và vòng đời

- Một request tại một thời điểm; đợi response rồi nghỉ 250 ms trước khi chụp frame tiếp theo. Không có hàng đợi frame bằng setInterval.
- Timeout chụp/gửi/nhận là 12 giây: dừng phiên và hiển thị lỗi để người dùng bật lại sau khi kiểm tra server.
- Kết quả cũ hết hạn sau 3 giây nếu chưa có kết quả mới. Điều này cũng xóa khung/cảnh báo cũ khi frame tiếp theo quá chậm.
- Token của phiên ngăn callback cũ ghi đè phiên mới hoặc xóa timeout của phiên mới.
- Nếu quyền camera được cấp sau Dừng/unmount, stream vừa cấp được dừng ngay.
- API lỗi, webcam ngắt kết nối: dừng phiên, xóa kết quả, hiện thông báo. Đổi tab sang trạng thái hidden: dừng camera; khi quay lại cần bấm Bật camera.
- Client abort không thể hủy phép suy luận đã bắt đầu trên server; backend giới hạn một inference, từ chối yêu cầu mới khi đang bận.

### Âm thanh

- AudioContext được mở/resume từ hành động Bật camera, Bật âm thanh hoặc Thử âm thanh.
- Hai lần nhận diện liên tiếp cùng mã, cách nhau dưới 4 giây, mới cảnh báo. ID theo frame không được dùng làm ID theo thời gian.
- Ưu tiên mức cao nhất hiện có; mỗi mã cooldown 5 giây. Khi còn biển nguy hiểm, không chen cảnh báo cấp thấp vào.
- Tiếng báo: nguy hiểm 880 Hz, chú ý 660 Hz, thông tin 440 Hz; âm ngắn 350 ms, có ramp âm lượng.
- Nếu có giọng `vi-*`, đọc `warning`/tên biển bằng SpeechSynthesis. Hủy hàng đợi cũ trước khi đọc cảnh báo mới. Thiếu giọng hoặc speech lỗi vẫn có tiếng báo.
- Tắt tiếng, mất kết quả, dừng camera và unmount hủy speech/tone. Unmount đóng AudioContext.

### Backend

`app.py` dùng `run_in_threadpool` cho suy luận tại cả `/predict` và `/predict/image`, giúp event loop tiếp tục phục vụ trong lúc model chạy. Một lock dùng chung ngăn truy cập YOLO đồng thời. Request khi model bận hoặc chưa sẵn sàng nhận HTTP 503; không xếp hàng chờ xử lý frame cũ. Không đổi trọng số, thuật toán phân loại hoặc API response.

## Kiểm thử

- **Frontend: 126 tests / 13 files passed**, gồm 104 tests hồi quy T1–T8 và 22 tests mới.
- **Backend: 3 tests passed**: model chưa sẵn sàng; từ chối concurrency và giải phóng lock sau lỗi; event loop vẫn chạy trong lúc inference đang bận.
- `npm.cmd run build`: đạt (TypeScript + Vite).
- `npm.cmd run lint`: đạt, không cảnh báo.
- `git diff --check`: đạt.

Test mới bao phủ: frame JPEG đúng kích thước, không request chồng nhau, abort và bỏ response muộn, cấp quyền sau unmount, quyền bị từ chối, HTTP không an toàn, timeout, hết hạn kết quả, lỗi API, camera ngắt, tab ẩn, restart; lọc confidence, xác nhận theo mã, cooldown, ưu tiên nguy hiểm; tiếng báo thiếu voice, giọng Việt, mute, audio bị chặn và cleanup.

### E2E Edge + model thật

Script lưu trong repo: `scripts/webcam-smoke.mjs`. Không cần thêm dependency npm. Script tạo video Y4M từ `backend/tests/anh-1-5139.jpg`, dùng media stream giả lập của Edge; capture canvas, upload, API và model đều chạy thật. Không mở webcam vật lý.

Kết quả lần chạy đạt:

- Hai biển: **I.423 — Chú ý — 100.0%**, **P.131a — Nguy hiểm — 99.9%**.
- Banner `data-level=2`, 2 bbox, không tràn trang tại 1280×900, 390×844, 320×640.
- `maxInflight=1` trong toàn phiên; âm đầu tiên sau 2 requests; không phát lại trong cửa sổ 1,8 giây kiểm tra cooldown.
- Tắt tiếng rồi chờ 5,5 giây: số tone không tăng.
- Dừng: không có request mới, 0 bbox, video.srcObject=null, track đã stop.
- Mở lại rồi chuyển trang Giới thiệu: không có request mới, track thứ hai đã stop.
- Mẫu đo: inference 858 ms, độ trễ chụp→response→state 920 ms; một ảnh chụp giao diện ghi 541 ms. Đây là mẫu đo trong phiên, không phải p95 hoặc cam kết FPS.
- Edge nhận có giọng tiếng Việt. E2E ghi nhận phát tone; lời đọc qua loa chưa được nghe/đánh giá trực tiếp.

Bằng chứng local (được gitignore vì có thể tái tạo):

- [JSON kết quả](test-results/t9/evidence.json)
- [Desktop](test-results/t9/camera-1280.png)
- [Mobile 390 px](test-results/t9/camera-390.png)
- [Mobile 320 px](test-results/t9/camera-320.png)

Chạy lại automated checks từ gốc repo:

```powershell
cd frontend
npm.cmd test
npm.cmd run build
npm.cmd run lint
cd ..
backend/.venv/Scripts/python.exe -m unittest discover -s backend/tests -p 'test_*.py' -v
```

Chạy lại E2E, mở backend port 8019 và Vite port 5179 trong hai terminal:

```powershell
cd backend/src
../.venv/Scripts/python.exe -m uvicorn app:app --host 127.0.0.1 --port 8019
```

```powershell
cd frontend
$env:VITE_BACKEND_URL='http://127.0.0.1:8019'
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5179
```

Terminal thứ ba:

```powershell
cd frontend
node scripts/webcam-smoke.mjs
```

Script mặc định dùng Edge Windows, Python từ backend/.venv. Có thể đổi APP_URL, EDGE_PATH, CDP_PORT bằng biến môi trường. Trong phiên Codex này, Edge chạy trong sandbox không trả lời DevTools; chạy kiểm thử với quyền thực thi ngoài sandbox đã thành công.

## Các file chính

| File | Vai trò |
| --- | --- |
| src/pages/CameraPage.tsx | Trang camera, điều khiển, preview và kết quả |
| src/hooks/useCameraPrediction.ts | Stream, chụp/gửi tuần tự, timeout, TTL, cleanup |
| src/hooks/useWarningAudio.ts | Tiếng báo, giọng đọc, mute, cleanup |
| src/utils/cameraWarnings.ts | Ngưỡng tin cậy, xác nhận liên tiếp, ưu tiên/cooldown |
| src/index.css | Giao diện camera responsive |
| backend/src/app.py | Chạy inference ngoài event loop, chặn concurrency |
| *.test.ts(x), backend/tests/test_inference_concurrency.py | Kiểm thử hồi quy và vòng đời |
| scripts/webcam-smoke.mjs | E2E có thể chạy lại với model thật |

## Giới hạn và nghiệm thu vật lý

- Chưa có object tracking cho video đang chuyển động. Bbox cố ý nằm trên frame đã xử lý, tách khỏi preview trực tiếp. Tốc độ cập nhật phụ thuộc model và máy, không phải 30 FPS.
- Ngưỡng 0.65/0.35 và hai lần xác nhận là giá trị khởi đầu, chưa được tối ưu trên tập video webcam có nhãn.
- Chưa benchmark độ chính xác với các biển cầm tay, ánh sáng kém, rung, nghiêng hoặc toàn bộ 187 lớp.
- Cần chạy trên webcam và loa máy demo: I.423, P.131a và một biển thông tin; giữ biển để kiểm tra chống lặp; bỏ biển khỏi camera; tắt/bật tiếng; dừng/rời trang. Xác nhận nghe rõ lời cảnh báo hoặc tiếng báo dự phòng và camera tắt hoàn toàn.
- Báo cáo REVIEW-T7-T8-T9.md trước đó được giữ nguyên để lưu kết quả rà soát trước khi triển khai T9.

Tham khảo API: [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [SpeechSynthesis.getVoices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices), [AudioContext.resume](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/resume).
