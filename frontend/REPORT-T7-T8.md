# Báo cáo T7–T8 — Bounding box, bảng kết quả & cảnh báo

Ngày: 12/11/2026. Nhánh: `feat/T7-T8-bbox-results` (tách từ `main` @ 393138a).

## Kết luận

| Task | Tiêu chí xong | Bằng chứng | Kết luận |
| --- | --- | --- | --- |
| T7 — Hiển thị bbox | bbox khớp ảnh demo ở mọi kích thước màn hình, scale đúng khi resize, ảnh dọc/ngang | E2E Edge headless + backend thật, 5 viewport (1920→320 px) × ảnh ngang, ảnh dọc, ảnh JPEG có EXIF xoay 90°: sai lệch tối đa 0,028 px màn hình | Đạt |
| T8 — Bảng & cảnh báo | Ảnh test hiện I.423 (Chú ý) + P.131a (Nguy hiểm), banner đỏ; 3 mức màu; xử lý không có biển | E2E với `backend/tests/anh-1-5139.jpg`: bảng `P.131a=Nguy hiểm`, `I.423=Chú ý`, banner `data-level=2` (đỏ). Ảnh không có biển: banner trung tính, không vẽ khung, không có bảng | Đạt |

## Hệ toạ độ bbox (đã xác nhận)

- Code: `app.py` mở ảnh bằng PIL, không resize; `models.py` lấy `box.xyxy` (Ultralytics đã scale về
  ảnh gốc) và dùng chính toạ độ đó để `crop` ảnh gốc ⇒ **pixel ảnh gốc, `[x1, y1, x2, y2]`**.
- Thực nghiệm: ảnh 2000×1331 → `I.423 [710,486,807,587]`; cùng ảnh resize ½ → `[354,243,403,294]`;
  crop ảnh gốc theo bbox ra đúng 2 biển.
- Backend **không** xoay ảnh theo EXIF ⇒ bbox nằm trong hệ pixel thô của file.

## Cách làm

- **T7** `DetectionOverlay`: ảnh kết quả đặt trong khung có `aspect-ratio` = tỉ lệ ảnh gốc, ảnh lấp đầy
  khung (không letterbox); khung bbox định vị bằng **%** theo `naturalWidth/naturalHeight`, nên tự
  co giãn theo màn hình mà không cần đo lại khi resize. Chiều cao tối đa 420 px (mobile 60vh), ảnh dọc
  tự thu hẹp chiều ngang. Màu khung theo mức (xanh/cam/đỏ), nhãn `#id mã` đặt cạnh khung.
- **EXIF**: ảnh dọc chụp bằng điện thoại thường là pixel ngang + cờ xoay. Trình duyệt hiển thị ảnh đã
  xoay, còn bbox ở hệ pixel thô ⇒ đọc tag Orientation trong JPEG (`utils/exifOrientation.ts`, không thêm
  thư viện) và biến đổi bbox theo đủ 8 giá trị. Chưa đọc xong EXIF thì chưa vẽ khung để không nháy sai.
- **T8** `WarningBanner`: màu theo mức cao nhất (0 xanh, 1 cam, 2 đỏ), nêu biển ở mức đó + đếm theo mức;
  mức ≥ 1 dùng `role="alert"`. Không có biển → banner trung tính.
  `ResultsTable`: cột #, biển báo (mã/tên/lời cảnh báo), mức (badge `.level-N` sẵn có), độ tin cậy
  (classifier + detector); xếp Nguy hiểm lên trước; `#` khớp nhãn trên ảnh.
- Dữ liệu lạ (thiếu bbox, level ngoài 0..2, thiếu `det_confidence`) không làm vỡ giao diện.

## File thay đổi

| File | Nội dung |
| --- | --- |
| src/utils/detection.ts (+ .test.ts) | Mức cảnh báo, sắp xếp, bbox → %. |
| src/utils/exifOrientation.ts (+ .test.ts) | Đọc EXIF Orientation JPEG, đổi bbox theo hướng ảnh. |
| src/components/DetectionOverlay.tsx (+ .test.tsx) | T7: ảnh + khung bbox. |
| src/components/WarningBanner.tsx, ResultsTable.tsx | T8: banner cảnh báo, bảng kết quả. |
| src/components/ResultsPanel.test.tsx | Test banner + bảng. |
| src/pages/DetectPage.results.test.tsx | Test tích hợp trang với response thật của ảnh test. |
| src/pages/DetectPage.tsx | Tích hợp: thay danh sách `<ul>` của T6 bằng banner + ảnh bbox + bảng (đã được duyệt). |
| src/pages/DetectPage.test.tsx | Sửa 2 assertion T6 cho khớp bảng mới (đã được duyệt). |
| src/index.css | Thêm style T7/T8, dùng token màu sẵn có. |

Không sửa backend, model, API client/types, hook `usePrediction`, `ImageUpload`, dependency hay lockfile.

## Kiểm chứng

- `npm test`: **10 test files, 104 tests passed** (51 test cũ + 53 test mới).
- `npm run build`: đạt. `npm run lint`: đạt, không cảnh báo. `git diff --check`: đạt.
- E2E thật: backend `uvicorn` cổng 8000 + Vite 5174, điều khiển Edge headless qua DevTools Protocol
  (script tạm ngoài repo): upload file → bấm Nhận diện → đo `getBoundingClientRect` của từng khung so với
  bbox backend ở 1280×900, 1920×1080, 900×800, 390×844, 320×640. Kết quả sai lệch ≤ 0,03 px, không có
  cuộn ngang. Ảnh: `anh-1-5139.jpg` (ngang), bản crop 800×1331 (dọc), bản gắn EXIF Orientation=6,
  `tải xuống.jpg` (220×229, P.124a), bản crop mặt đường (0 biển).

## Rủi ro / giới hạn

- Nhãn đặt cạnh khung; khi nhiều biển sát nhau theo chiều ngang nhãn có thể che nhau (bảng vẫn đủ thông tin).
- Chỉ đọc EXIF của JPEG; PNG/WebP có cờ xoay (hiếm) chưa xử lý.
- Backend nhận diện trên pixel thô: ảnh điện thoại có cờ xoay được detect ở tư thế nằm nghiêng
  — ảnh hưởng độ chính xác model, ngoài phạm vi frontend.
- Ảnh kết quả hiển thị lại cùng ảnh với ô xem trước T5 (hai ảnh trên trang).
- CSS `.prediction-list` của T6 không còn dùng; giữ nguyên để không đụng thêm code cũ.

## Chạy lại

Từ `frontend/`: `npm test`, `npm run build`, `npm run lint`.
Ứng dụng: `cd backend/src && uvicorn app:app --port 8000`; `cd frontend && npm run dev`, chọn
`backend/tests/anh-1-5139.jpg`, bấm Nhận diện, thử co giãn cửa sổ / DevTools chế độ mobile.
