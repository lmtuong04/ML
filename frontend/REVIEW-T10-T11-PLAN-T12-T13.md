# Rà soát T10–T11 và đề xuất T12–T13

Ngày: 18/11/2026 (Asia/Bangkok). Commit: `a0dd2f3`.
Branch mới: `feat/T12-T13-test-build-docs`, tách từ `main`.

## Phạm vi và kết quả kiểm chứng

Rà soát cấu trúc repo, luồng frontend và các test liên quan T10/T11, cấu hình build/API, backend khởi động và nạp model, dependencies, README, danh mục model và scripts. Không huấn luyện lại, đánh giá toàn bộ dataset hay đọc trọng số nhị phân như mã nguồn. Chưa chạy backend/model thật, trình duyệt thật hoặc cài đặt trên máy sạch trong lần này. Báo cáo cũ chỉ dùng làm bối cảnh, không coi là bằng chứng kiểm chứng lại.

Môi trường hiện có: Windows, Node v24.22.1, npm 11.19.1. Các lệnh chạy trong `frontend/`:

| Kiểm tra | Kết quả |
| --- | --- |
| `npm.cmd test` | 23 files, 323 tests passed; exit 0 |
| `npm.cmd run build` | TypeScript + Vite thành công; tạo `dist/`; exit 0 |
| `npm.cmd run lint` | exit 0 |

PowerShell chặn `npm.ps1`; dùng `npm.cmd` chạy cùng npm scripts, không thay đổi ExecutionPolicy. Chưa chạy `npm ci`: kết quả trên sử dụng node_modules hiện có, chưa xác nhận khả năng tái lập từ lockfile trên môi trường sạch.

## T10 — Lịch sử nhận diện

**Kết luận: đã triển khai đúng hướng và đạt các test hiện có; cần nghiệm thu reload trên trình duyệt thật để chốt tiêu chí trong ảnh.**

- `src/pages/DetectPage.tsx` gọi `useRecordHistory` khi nhận diện thành công.
- `src/history/store.ts` lưu vào IndexedDB `traffic-sign-history`, kho `records`; chờ transaction hoàn tất khi ghi.
- `record.ts` và `service.ts` lưu tên file, thời gian, kết quả, ảnh thu nhỏ, bbox; giới hạn 30 mục, xử lý dữ liệu hỏng và quota.
- `/history` tải lại dữ liệu, xem chi tiết, chọn bằng `?id=`, xoá từng mục/xoá tất cả và đồng bộ các tab.
- Test bao phủ lưu thành công, không lưu khi nhận diện lỗi, giới hạn dung lượng, migration, DB bị chặn, timeout, xoá, lỗi đọc và cập nhật giữa tab.

Giới hạn bằng chứng: `HistoryPage.test.tsx` kiểm tra reload bằng unmount/mount lại với memory store; `store.test.ts` dùng FakeIndexedDb tự viết. Hai nhóm này chưa thay thế được F5/đóng mở trang với IndexedDB thật.

Phạm vi hiện tại là lịch sử **ảnh tải lên**, không lưu frame camera; `/about` nói rõ điều này. Ảnh yêu cầu T10 không nêu phải lưu camera, nên không coi đó là thiếu tính năng.

Điểm cần cải thiện:

1. `useRecordHistory` chỉ console.warn khi ghi lỗi. Người dùng vẫn thấy nhận diện thành công nhưng không biết lịch sử chưa lưu. Nên có thông báo không chặn luồng nếu bổ sung xử lý lỗi.
2. `loadErrorMessage` hướng dẫn dùng “Xoá tất cả” khi đọc thất bại; nhánh UI lỗi với danh sách rỗng chỉ có “Thử lại”. Cần thống nhất thông báo và thao tác thật.
3. Ghi lịch sử chạy nền sau khi có kết quả; cần thử reload ngay sau nhận diện và sau khi ghi xong, để xác định rõ thời điểm dữ liệu đã được lưu.

## T11 — Hoàn thiện UI/UX

**Kết luận: đã có đủ ba hạng mục theo ảnh ở mức mã nguồn và automated tests; chưa xác nhận toàn bộ trải nghiệm thực tế hoặc tuân thủ WCAG đầy đủ.**

| Yêu cầu | Bằng chứng |
| --- | --- |
| Dark mode | `theme/theme.ts`, `theme/useTheme.ts`, `ThemeToggle.tsx`, CSS tokens; nhớ lựa chọn, theo hệ điều hành khi chưa chọn, đồng bộ tab; script trong index.html áp dụng sớm |
| Accessibility | Skip link, focus khi đổi trang/xoá lịch sử, thao tác bàn phím, nhãn ARIA, live region, focus-visible, reduced motion; test tương phản các cặp màu được khai báo |
| `/about` hoàn chỉnh | Cách sử dụng, mức cảnh báo, nhóm biển, hạn chế nhận diện, quyền riêng tư, liên kết sang các trang chức năng |

Các test đều pass. Test tương phản hiện tính từ CSS tokens và test DOM chạy jsdom; chưa bao phủ mọi màu render thực tế, responsive, screen reader hoặc toàn bộ tiêu chí WCAG. Nên nghiệm thu desktop/mobile, sáng/tối, bàn phím và đọc màn hình trước khi chốt T11.

## Các khoảng trống phục vụ T12–T13

1. README gốc còn `pip install -r src/requirements.txt`, `cd src` và cây thư mục cũ, trong khi backend đã nằm dưới `backend/`.
2. README gốc thiếu hướng dẫn frontend, Node/npm, biến môi trường, test/build và cách nối hai dịch vụ.
3. `backend/docs/README.md` mô tả bản GTSRB 43 lớp cũ, dễ nhầm với hệ thống Việt Nam 187 lớp hiện tại.
4. Backend requirements chưa chốt phiên bản tương thích; cài mới cần kiểm chứng Python/PyTorch/Ultralytics/Piper cùng model đã lưu.
5. Model detector/classifier PT, class_names và model/config TTS đều được Git theo dõi. Cần ghi rõ những file cần cho runtime; không yêu cầu người dùng train lại để chạy web.
6. `vite.config.ts` lấy `VITE_BACKEND_URL` từ `process.env`; chưa gọi `loadEnv`. Không nên hướng dẫn rằng chỉ sửa biến này trong `.env` chắc chắn đổi proxy nếu chưa kiểm tra/sửa cách nạp cấu hình.
7. Build `dist` thành công chưa đảm bảo một static host bất kỳ chuyển tiếp `/api`. Cần hướng dẫn API base lúc build hoặc reverse proxy, cùng fallback về index.html cho các route SPA.
8. Script webcam smoke hiện gắn với Windows/Edge và dữ liệu/kết quả kỳ vọng cụ thể. Cần kiểm tra lại sau cập nhật model; không coi script này là kiểm thử đa nền tảng sẵn có.

## Đề xuất T12 — Test & build

Tiêu chí bắt buộc theo ảnh: `npm test` pass và `npm run build` không lỗi.

1. Chốt môi trường Node được hỗ trợ theo `package.json`; từ checkout sạch chạy `cd frontend`, `npm ci`, `npm test`, `npm run build`. Ghi commit, phiên bản và exit code.
2. Giữ bộ 323 tests hiện có; chỉ bổ sung test cho khoảng trống có ý nghĩa, nhất là lưu → reload thật → xem lại kết quả/ảnh/bbox, giữ theme sau reload và đường dẫn `/history`, `/about` trên bản build.
3. Kiểm thử trình duyệt với API/model thật: nhận diện một ảnh, xem lịch sử sau F5, đổi theme, điều hướng bàn phím, responsive; kiểm tra camera/âm thanh nếu môi trường hỗ trợ. Không cố định kết quả của model cũ khi trọng số đã đổi.
4. Kiểm tra backend concurrency hiện có và smoke `/health`, `/predict`, `/tts` để xác nhận tích hợp; tách test không cần weights khỏi smoke cần model thật.
5. Đề xuất CI chạy `npm ci → npm test → npm run build` trong frontend, lint là kiểm tra bổ sung. CI giúp duy trì kết quả, không phải yêu cầu bắt buộc thêm từ ảnh.
6. Chỉ sửa lỗi tái hiện được và ghi báo cáo nghiệm thu, không viết lại tính năng đã pass.

Điều kiện hoàn tất: hai lệnh bắt buộc exit 0 sau cài sạch; bằng chứng gắn với commit; phân biệt rõ test tự động, smoke thật và phần chưa kiểm chứng.

## Đề xuất T13 — Đóng gói & tài liệu

Tiêu chí bắt buộc: người khác chạy được hệ thống chỉ theo README.

1. Viết lại README gốc theo cấu trúc backend/frontend: prerequisites đã thử, clone, tạo venv, cài backend, chạy API và frontend ở hai terminal, URL và dấu hiệu khởi động thành công.
2. Ghi đúng đường dẫn requirements/model/ảnh mẫu; liệt kê model cần thiết, CPU/GPU và TTS tuỳ chọn cùng hành vi khi thiếu giọng đọc.
3. Hướng dẫn cấu hình `VITE_API_BASE`, backend URL, cổng mặc định và thời điểm cấu hình được nạp. Kiểm chứng từng ví dụ.
4. Tách cách chạy dev, test/build, preview và triển khai static: API/proxy, SPA fallback, localhost/HTTPS cho camera. Không coi file dist tự chứa backend/model.
5. Chốt dependencies backend đã kiểm chứng; phân biệt runtime với công cụ train/demo nếu cần. Cập nhật hoặc đánh dấu tài liệu GTSRB là legacy để tránh hai bộ chỉ dẫn mâu thuẫn.
6. Bổ sung troubleshooting: PowerShell dùng npm.cmd, sai Node/Python, port bận, model thiếu, API offline, quyền camera, TTS và phạm vi lưu lịch sử trong trình duyệt.
7. Nghiệm thu từ clone và venv/node_modules mới, làm đúng từng bước README: health sẵn sàng → upload ảnh → nhận kết quả → lịch sử sau reload. Ghi kết quả và giới hạn hệ điều hành đã thử.

Docker/Compose hoặc gói release là lựa chọn bổ sung; ảnh không yêu cầu Docker. Ưu tiên hướng dẫn chạy local đã kiểm chứng trước.

## Trạng thái sau lần rà soát

Đã tạo branch, chạy kiểm tra hiện trạng và thêm báo cáo này. Chưa sửa mã ứng dụng, test, cấu hình, dependencies hoặc README để triển khai T12/T13; chưa commit/push. T12 đã đạt hai lệnh trên môi trường hiện có nhưng chưa được nghiệm thu cài sạch; T13 chưa đạt vì README hiện tại chưa đủ và sai đường dẫn.
