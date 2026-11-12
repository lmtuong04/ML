# Rà soát T7/T8 và đề xuất T9

Ngày kiểm tra: 12/11/2026 (Asia/Bangkok).
Commit được kiểm tra: `d02becc318f4d3f67e7195d15b9d84ebcd65b39e`.

## Đồng bộ GitHub

- Remote đúng: https://github.com/lmtuong04/ML.git.
- Ban đầu workspace ở `feat/frontend-t1-t3`, commit `40c9ef4`, mới đến T6. Local `main` còn ở `4c741c5`, chậm 10 commits.
- Đã fetch origin thành công, chuyển sang main và fast-forward đến `d02becc` (merge PR #5 về T7/T8).
- `git rev-list --left-right --count HEAD...origin/main` = `0 0`. Working tree sạch trước khi thêm báo cáo này.
- Đây là xác nhận đồng bộ nhánh main; không có nghĩa mọi nhánh thử nghiệm phải được merge vào main.

## Phạm vi

Rà soát cấu trúc repo, frontend React/TypeScript, backend FastAPI, pipeline detector → crop → classifier, bảng tên/cảnh báo, scripts demo, mã huấn luyện trong hai notebook, cấu hình, test và báo cáo hiện có. Kiểm tra sự hiện diện của trọng số PT/ONNX và dữ liệu (9.463 file được Git theo dõi trong backend/data). Không huấn luyện lại, không suy luận trên toàn bộ dataset, không diễn giải file trọng số nhị phân như mã nguồn. Kết luận dưới đây dành cho tiêu chí nghiệm thu trong ảnh, không phải đánh giá độ chính xác trên toàn bộ 187 lớp.

## Kết luận T7/T8

| Task | Kết luận | Căn cứ |
| --- | --- | --- |
| T7 — Hiển thị bbox | Đạt tiêu chí MVP với ảnh demo và các viewport đã kiểm tra | Overlay dùng tọa độ % theo kích thước ảnh; kiểm tra browser thật ở 5 viewport, sai lệch dưới 0,016 CSS px |
| T8 — Bảng kết quả và cảnh báo | Đạt tiêu chí trong ảnh | Upload ảnh thật qua UI/API/model: I.423 = Chú ý, P.131a = Nguy hiểm, banner đỏ |
| T9 — Webcam + âm thanh | Chưa triển khai trên web | CameraPage.tsx còn là trang tạm; frontend chưa có luồng camera hay phát lời cảnh báo |

T7: `DetectionOverlay.tsx` tạo URL ảnh, chờ kích thước tự nhiên và EXIF, rồi đổi bbox pixel gốc thành phần trăm; `detection.ts` kiểm tra/clamp bbox. Khung và ảnh chung hệ tọa độ. `exifOrientation.ts` có biến đổi đủ 8 hướng JPEG.

T8: `ResultsTable.tsx` có mã, tên, lời cảnh báo, mức, confidence classifier và detector; nguy hiểm lên trước, ID khớp bbox. `WarningBanner.tsx` lấy mức cao nhất trong signs, hỗ trợ xanh/cam/đỏ và trạng thái không có biển. `DetectPage.tsx` đã nối tất cả với kết quả thật của usePrediction.

## Kiểm chứng độc lập trong lần rà soát này

- `npm.cmd test`: 10 files, 104 tests passed.
- `npm.cmd run build`: TypeScript + Vite thành công.
- `npm.cmd run lint`: exit code 0.
- `git diff --check`: đạt trước khi thêm báo cáo.
- Dùng `npm.cmd` vì PowerShell chặn npm.ps1 theo ExecutionPolicy.
- Chạy FastAPI với model thật trên 127.0.0.1:8017 và Vite trên 127.0.0.1:5178, proxy đúng backend.
- Edge headless qua CDP: chọn `backend/tests/anh-1-5139.jpg`, bấm Nhận diện, đọc DOM và đo bounding rectangles.
- Bảng: P.131a / Nguy hiểm / 99,8%; I.423 / Chú ý / 100,0%. Viền banner đỏ `rgb(220, 38, 38)`, data-level=2.

| Viewport | Sai lệch bbox tối đa, CSS px | Tràn ngang toàn trang |
| --- | ---: | --- |
| 1920×1080 | 0,015375 | Không |
| 1280×900 | 0,015375 | Không |
| 900×800 | 0,015485 | Không |
| 390×844 | 0,014500 | Không |
| 320×640 | 0,012515 | Không |

Sai lệch đo giữa hình chữ nhật bbox render và tọa độ backend quy đổi theo vùng ảnh thực. Đây là kiểm tra độ khớp hiển thị, không phải IoU với nhãn ground truth. Không thể suy rộng thành đã thử mọi thiết bị/trình duyệt. Test ảnh dọc, EXIF, ảnh rỗng và đổi ảnh trong lần này là automated tests; báo cáo REPORT-T7-T8.md còn mô tả E2E các ca đó từ lần trước, không tính là đã chạy lại ở đây.

## Điểm cần cải thiện

1. `readFileOrientation` chỉ đọc khi MIME đúng image/jpeg, trong khi validateImage chấp nhận MIME rỗng. JPEG xoay có MIME rỗng sẽ bỏ qua EXIF và có thể lệch bbox. Nên nhận diện header JPEG hoặc bổ sung fallback theo tên file. Không ảnh hưởng ảnh demo vừa nghiệm thu.
2. Nhãn bbox sát nhau có thể chồng lấp hoặc bị cắt ở mép ảnh. Nên bổ sung bố trí nhãn/tooltip nếu mở rộng T7.
3. Backend mở ảnh bằng PIL mà không chuẩn hóa EXIF: frontend sửa được hệ tọa độ, nhưng model vẫn nhận pixel có thể nằm nghiêng. Nếu chuẩn hóa phía backend sau này phải cập nhật hợp đồng tọa độ frontend đồng thời để tránh xoay hai lần.
4. `models.py` lưu `self.cls_conf` nhưng không dùng khi nhận top1; cần áp ngưỡng trước khi dùng kết quả để phát âm thanh T9.
5. `async def predict` gọi suy luận đồng bộ trực tiếp; một lần suy luận dài có thể chặn event loop. T9 cần tách công việc suy luận khỏi event loop, giới hạn concurrency cho model dùng chung.
6. README gốc dùng đường dẫn src/models/scripts cũ thay vì backend/...; backend/docs/README.md mô tả bản GTSRB 43 lớp cũ. Cần cập nhật để người khác chạy đúng hệ thống VN hiện tại.
7. Scripts demo.py/demo_yolo.py có webcam/pyttsx3 nhưng dùng pipeline GTSRB cũ; không phải bằng chứng T9 của web đã xong.

## Đề xuất triển khai T9

Ưu tiên một phiên webcam, tái sử dụng POST /predict và các component T8. Luồng: camera → video → canvas chụp frame JPEG → API → bbox + bảng + banner → bộ lọc cảnh báo → âm thanh.

1. **Camera:** thay trang tạm bằng nút Bật/Dừng camera, video, bật/tắt âm thanh, trạng thái và thông báo lỗi quyền/không có thiết bị. Dùng getUserMedia({video: true, audio: false}); triển khai qua localhost hoặc HTTPS. Camera chỉ mở khi người dùng bấm nút.
2. **Lấy frame:** bắt đầu với frame tối đa khoảng 960 px chiều dài, JPEG; đo latency thực tế rồi điều chỉnh. Chỉ một request đang chạy, lên lịch frame tiếp theo sau khi request kết thúc; không xếp hàng bằng setInterval. Gắn frame ID, kích thước và thời điểm chụp; loại response cũ sau dừng/restart.
3. **Bbox:** tách lớp vẽ khung từ DetectionOverlay để dùng cho cả ảnh và video. Tọa độ tính theo frame gửi lên API; tính đúng offset nếu video có letterbox, đồng bộ mirror nếu có. Bbox của frame cũ không thể mặc định khớp video đang chuyển động: cần xóa kết quả quá hạn, đo độ trễ, và nếu chưa đáp ứng thì dùng khung ảnh đã xử lý bên cạnh preview hoặc bổ sung tracking. Không cam kết 30 FPS trước benchmark.
4. **Âm thanh:** ưu tiên tiếng Việt từ speechSynthesis, kiểm tra voice thực có trên máy. Có thể dùng file âm thanh thu sẵn khi không có voice phù hợp. Chỉ đọc sau khi bật âm thanh; ưu tiên level 2, tiếp đến level 1. Đề xuất ban đầu xác nhận cùng mã 2/3 lần suy luận, cooldown 4–6 giây theo mã; hiệu chỉnh theo độ trễ và kiểm thử thực. Không dùng sign_id làm ID theo thời gian vì backend đánh số lại mỗi frame. Dừng/hủy hàng đợi khi tắt hoặc rời trang.
5. **Backend:** thực thi ngưỡng confidence; đưa inference ra khỏi event loop bằng cơ chế worker/thread phù hợp, đồng thời tuần tự hóa truy cập model chung hoặc dùng worker sở hữu model. Không mở concurrency vô hạn. Client abort không bảo đảm dừng inference đã chạy.
6. **Dọn tài nguyên:** dừng tracks, hủy request/timer, bỏ callback và speech queue khi Dừng/rời trang; xử lý tab ẩn và backend mất kết nối. Xử lý cả trường hợp quyền camera được cấp sau khi trang đã unmount.

Các file gợi ý: CameraPage.tsx, hooks/useCamera.ts, hooks/useCameraPrediction.ts, hooks/useWarningAudio.ts, components/CameraPreview.tsx và lớp BboxLayer dùng chung; tái sử dụng ResultsTable, WarningBanner, api/client và api/types. Đây là đề xuất, chưa triển khai T9.

Nghiệm thu T9: đưa biển thật trước webcam → khung đúng vị trí → mức/bảng đúng → nghe cảnh báo; giữ biển trước camera không gây nói liên tục; biển rời khung thì kết quả cũ hết hạn; Dừng hoặc chuyển trang thì camera/âm thanh/request đều dừng. Thử quyền bị từ chối, camera bận, API lỗi/chậm, đổi kích thước, thiếu voice tiếng Việt. Chạy hồi quy T7/T8 và đo latency/FPS trên máy demo. Webcam vật lý và chất lượng phát âm phải kiểm tra thực, không chỉ mock.

Tài liệu API đã đối chiếu: [MDN getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia), [MDN SpeechSynthesis.cancel](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/cancel).
