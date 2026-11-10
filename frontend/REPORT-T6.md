# Báo cáo T6 — Gọi nhận diện & trạng thái

Ngày: 10/11/2026.

## Kết luận

Đã triển khai đủ bốn trạng thái `idle / loading / success / error` cho luồng
nhận diện ảnh. Trạng thái nhận diện độc lập với trạng thái kết nối backend.
Đã kiểm chứng bằng test giao diện trong jsdom, build, lint và gọi API backend
thật qua proxy Vite. Chưa kiểm thử thao tác bằng trình duyệt thật.

## Hành vi

| Trạng thái | Điều kiện và giao diện |
| --- | --- |
| idle | Chưa gửi; hướng dẫn chọn ảnh hoặc bấm Nhận diện. Chọn ảnh không tự gọi API. |
| loading | Đang POST /predict; hiện thông báo và skeleton, khóa nút gửi để tránh trùng. |
| success | Hiện số biển, thời gian xử lý, mã/tên biển, mức cảnh báo, lời cảnh báo và độ tin cậy. Không tìm thấy biển vẫn là success. |
| error | Hiện thông báo lỗi qua role alert, giữ ảnh và cho phép thử nhận diện lại khi backend sẵn sàng. |

Nút Nhận diện chỉ bật khi có file và health đang online. Kiểm tra này cũng
có trong hàm gửi. Validate lại đuôi/MIME/dung lượng trước khi gọi API.
Gửi FormData field `file`, không tự đặt Content-Type; tái sử dụng client T3.

- HTTP lỗi: hiển thị thông báo do ApiError cung cấp; mất mạng có thông báo kết nối.
- JSON không đọc được: báo lỗi và cho thử lại.
- Timeout: 60 giây, hủy request và chuyển error, có thông báo riêng.
- Đổi/bỏ ảnh: hủy request, xóa kết quả/lỗi cũ và trở về idle.
- Rời trang: hủy request, dọn timer; phản hồi trễ không cập nhật giao diện.
- Định danh request bằng ref ngăn kết quả cũ ghi đè request mới, kể cả transport
  không thực thi abort. Ref cũng chặn hai lần gửi trước khi React render lại.
- Hủy phía client không bảo đảm dừng phép suy luận đang chạy phía backend.
- Không dùng /predict/image nên không chạy suy luận lần thứ hai để lấy ảnh.

## File thay đổi

| File | Nội dung |
| --- | --- |
| src/hooks/usePrediction.ts | State dạng discriminated union, gửi nhận diện, timeout, hủy và chống phản hồi cũ. |
| src/pages/DetectPage.tsx | Nối upload với hook, nút gửi/thử lại, hiển thị đủ bốn trạng thái và kết quả cơ bản. |
| src/pages/DetectPage.test.tsx | 15 test T6. |
| src/index.css | Style nút disabled, skeleton và danh sách kết quả; dùng token hiện có. |
| REPORT-T6.md | Báo cáo triển khai và kiểm chứng. |

Không sửa backend, model, API contract hoặc dependency manifest/lockfile.
Đã đồng bộ node_modules bằng npm ci theo lockfile hiện có (101 packages).

## Kiểm chứng

- `npm.cmd test`: **5 test files passed, 51 tests passed**.
  Trong đó 15 test T6; các test T3–T5 hiện có cũng đạt.
- `npm.cmd run build`: đạt, TypeScript + Vite, 35 modules transformed.
- `npm.cmd run lint`: đạt, không cảnh báo.
- `git diff --check`: đạt.

Test T6 bao phủ: idle, chọn ảnh không tự gửi, multipart đúng field, loading,
chặn gửi trùng, success có biển/không có biển, reset sau đổi/bỏ ảnh, HTTP
400/422/500 và retry, mất mạng, JSON lỗi, chặn gửi khi health chưa sẵn sàng,
file sai, timeout, phản hồi trễ, đổi ảnh khi đang xử lý, cleanup khi unmount.
Test dùng fetch mock và object URL mock; không xác minh khả năng giải mã ảnh
hay bố cục trực quan của trình duyệt thật.

### Backend thật qua proxy

Khởi động backend local cổng 8000 và Vite kiểm tra ở cổng 5174.

- `GET http://127.0.0.1:5174/api/health`: `status=ok`, `model_loaded=true`.
- `POST /api/predict` với `backend/tests/anh-1-5139.jpg`: nhận 2 biển,
  I.423 và P.131a; thời gian suy luận trong lần đo 2064.8 ms.
- `POST /api/predict` với `a.txt`, MIME text/plain: HTTP 400,
  `File phải là ảnh (jpg, png, ...)`.

Đây là kiểm tra API thật qua proxy, không phải E2E thao tác upload trên trình duyệt.
Đã dừng hai tiến trình backend/Vite tạm sau khi kiểm tra.

## Giới hạn và phần tiếp theo

- T5 vẫn kiểm tra metadata; ảnh hỏng nhưng có đuôi/MIME hợp lệ chưa được
  chặn bằng giải mã phía client. Backend có thể trả lỗi và T6 sẽ hiển thị error.
- API client dùng kiểu TypeScript, chưa có kiểm tra schema JSON tại runtime;
  giả định response thành công tuân thủ contract backend hiện có.
- Kết quả hiển thị dạng danh sách cơ bản; chưa vẽ bounding box, chưa triển khai camera.
- Timeout 60 giây là giá trị ban đầu; có thể điều chỉnh theo thời gian suy luận
  thực tế trên máy triển khai.

## Chạy lại

Từ `frontend/`: `npm.cmd test`, `npm.cmd run build`, `npm.cmd run lint`.
Để chạy ứng dụng: bật backend bằng `uvicorn app:app --port 8000` trong
`backend/src` với môi trường Python của dự án; chạy `npm.cmd run dev` trong
`frontend`, chọn ảnh rồi bấm Nhận diện.
