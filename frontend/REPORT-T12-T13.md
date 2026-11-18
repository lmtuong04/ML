# Báo cáo hoàn thiện T12 — Test & build và T13 — Đóng gói & tài liệu

Ngày: 18/11/2026, Asia/Bangkok.
Branch: `feat/T12-T13-test-build-docs`.
Nền mã nguồn: `a0dd2f3` (main sau merge T11).
Trạng thái bàn giao: thay đổi ở working tree để review, **chưa commit/push**.

## 1. Kết luận theo yêu cầu

| Task | Tiêu chí | Kết quả |
| --- | --- | --- |
| T12 | npm test pass | **Đạt: 326 tests / 24 files, exit 0**, sau npm ci |
| T12 | npm run build không lỗi | **Đạt: TypeScript + Vite, exit 0**, tạo dist |
| T13 | Người khác chạy theo README | **Đạt trong phạm vi Windows x64/Python 3.13.7 đã kiểm chứng**: dependencies cài vào venv mới, API/model thật khởi động, frontend build kết nối và nhận diện thành công |

Không tuyên bố đã thử trên mọi máy hoặc OS. Không phải một người dùng độc lập đã làm theo README: agent kiểm chứng trực tiếp các lệnh và luồng ứng dụng trong workspace hiện tại với môi trường dependencies mới. Không tạo clone mới của toàn bộ dataset/model; source/model dùng từ checkout hiện tại.

## 2. Những gì đã thay đổi

### T12

- `vite.config.ts`: đọc env theo mode bằng loadEnv; sửa vấn đề `.env` không thực sự đổi đích proxy. Dev và preview dùng chung proxy `/api`, bỏ tiền tố khi chuyển tới FastAPI.
- Dev 5173 và preview 4173 bật strictPort để không âm thầm đổi origin, làm người dùng tưởng lịch sử biến mất.
- `vite.config.test.ts`: thêm 3 tests về env file, environment override, fallback, rewrite và proxy preview; được đưa vào kiểm tra TypeScript của tsconfig.node.
- `scripts/release-smoke.mjs`: browser thật bằng CDP, profile tạm, API/model thật, native IndexedDB. Có timeout, ghi evidence khi pass/fail, đóng browser và dọn profile tạm. Không đụng profile cá nhân.
- `package.json`: thêm `npm run test:smoke`; giữ npm test chạy một lần, không watch.
- `.github/workflows/frontend.yml`: npm ci → test → lint → build, upload artifact dist. Workflow có quyền contents:read; chưa chạy trên GitHub vì chưa push.

### T13

- Viết lại README gốc thành quickstart hai terminal với đường dẫn thực `backend/` và `frontend/`.
- Thêm requirements-runtime với phiên bản dependency trực tiếp và constraints chụp từ **venv mới đã cài thành công**, thay vì yêu cầu người dùng dùng môi trường cũ.
- Thêm requirements-tts riêng, mô tả rõ phần giọng server tuỳ chọn, không ngăn API nhận diện khi chưa cài.
- Sửa `.env.example` dùng 127.0.0.1 cho đích backend.
- Thay README backend GTSRB cũ bằng chỉ dẫn tới tài liệu hiện tại, phân biệt demo legacy với web 187 lớp.
- Bổ sung hướng dẫn model, API, kiểm tra health, test/build/preview, SPA fallback, reverse proxy, HTTPS camera, phạm vi origin của history/theme và troubleshooting.
- Gitignore loại venv nghiệm thu `.venv-*`; không đưa dependencies đã cài hoặc browser evidence vào source.

Không đổi weights, thuật toán model hoặc luồng UI T10/T11. Các cải thiện UX ngoài tiêu chí trong bản review trước (thông báo lỗi ghi lịch sử, hướng dẫn reset khi đọc lỗi) chưa được gộp vào T12/T13.

## 3. Môi trường và kiểm chứng

- Windows x64; Python 3.13.7; Node v24.22.1; npm 11.19.1.
- Frontend: cài lại bằng `npm.cmd ci --no-audit --no-fund`, thành công (101 packages). Không đổi lockfile/dependency frontend.
- Backend: tạo `backend/.venv-t12` mới bằng Python 3.13, pip install runtime với constraints. Thư mục venv khác tên hướng dẫn `.venv` để không ghi đè môi trường người dùng; quy trình cài/chạy giống README.
- Pip dùng wheel cache có sẵn; môi trường packages là mới, không phải kiểm chứng tải lại toàn bộ wheel từ Internet.

| Lệnh / kiểm tra | Kết quả |
| --- | --- |
| npm.cmd ci | exit 0 |
| npm.cmd test | 24 files, 326 tests pass; 48.79 s trong lượt đầy đủ cuối |
| npm.cmd run lint | exit 0 |
| npm.cmd run build | exit 0; 52 modules; JS 317.40 kB, gzip 100.45 kB |
| pip install runtime trong venv mới | exit 0 |
| pip check trong venv mới | No broken requirements found |
| unittest discover backend/tests | 3 tests pass |
| Uvicorn với venv mới | Application startup complete; detector/classifier load thật |
| GET /health | model_loaded=true, tts_loaded=false |
| npm.cmd run test:smoke | exit 0, evidence pass=true |
| git diff --check | Không có lỗi whitespace |

PowerShell chặn npm.ps1 nên dùng npm.cmd, cùng scripts npm. Lần browser đầu trong sandbox timeout CDP Page.enable; chạy lại với quyền thực thi browser ngoài sandbox đã pass. Đây không phải lỗi ứng dụng.

## 4. Browser smoke với bản build và model thật

Backend: 127.0.0.1:8000, venv mới. Frontend: Vite preview 127.0.0.1:4173 phục vụ dist. Edge headless, profile trống riêng cho mỗi lượt.

1. Browser gọi `/api/health` qua proxy preview, xác nhận model đã nạp.
2. Chọn file thật `backend/tests/anh-1-5139.jpg`, bấm Nhận diện. Có kết quả và một record trong native IndexedDB.
3. Mở `/history`: có thumbnail, bbox và tên file.
4. Reload toàn trang: nội dung chi tiết không đổi, thumbnail tải được, số record vẫn là một.
5. Đổi theme, reload: theme đã chọn được giữ.
6. Mở trực tiếp `/history`, `/about`, `/camera`: SPA phục vụ được route.
7. Kiểm tra từng route tại 1280, 390, 320 px: cả 9 tổ hợp không tràn ngang.
8. Tab → skip link, Enter → focus vào main bằng sự kiện bàn phím browser.
9. Xoá record, reload: lịch sử trống, IndexedDB không còn record.

Evidence local (không theo dõi Git):

- [JSON kết quả](test-results/release/evidence.json)
- [Screenshot about mobile](test-results/release/about-mobile.png)

Screenshot full-page đã được xem để đối chiếu giao diện tối trên mobile. Smoke không cố định tên biển/confidence của model cũ; kiểm tra kết quả thực, dữ liệu giữ lại và luồng tích hợp.

Kết quả này bổ sung bằng chứng còn thiếu trong review T10: đã xác nhận F5 bằng IndexedDB thật, không chỉ memory store/remount. Với T11, có thêm bằng chứng theme sau reload, route, bàn phím và responsive trên Edge; không đồng nghĩa chứng nhận WCAG toàn diện.

## 5. Cách người review chạy lại

Theo README gốc, chạy backend và frontend preview. Tại frontend:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run lint
npm.cmd run build
npm.cmd run preview
```

Terminal khác tại frontend:

```powershell
npm.cmd run test:smoke
```

Nếu muốn dùng ngay venv nghiệm thu còn ở máy này, từ gốc repo:

```powershell
backend/.venv-t12/Scripts/python.exe -m uvicorn app:app --app-dir backend/src --host 127.0.0.1 --port 8000
```

Người mới dùng `.venv` và các lệnh cài trong README; không cần file venv của máy này.

## 6. Giới hạn và việc không thuộc kết luận pass

- Chưa chạy CI trên GitHub; chỉ tạo workflow và chạy chuỗi kiểm tra tương ứng local.
- Chưa thử Linux/macOS, Python/Node khác, GPU/CUDA hoặc một máy độc lập. Constraints ghi rõ Windows/Python 3.13.
- Chưa cài và nghiệm thu Piper TTS, WAV/loa thực, webcam vật lý trong lượt T12/T13. Browser smoke không bật camera, chỉ kiểm tra trang camera và layout. Unit tests âm thanh/camera hiện có vẫn pass.
- Chưa kiểm chứng tải dependencies không dùng cache hoặc triển khai lên hosting thật. README mô tả yêu cầu proxy/fallback, không tuyên bố có deployment.
- Không đánh giá lại độ chính xác model trên toàn bộ dataset, không chứng nhận toàn bộ accessibility.
- Lịch sử ghi bất đồng bộ: smoke đợi transaction lưu hoàn tất trước F5. Đóng ngay khi vừa nhận kết quả vẫn có thể trước khi ghi xong; không tuyên bố bảo đảm persistence trước commit transaction.
- Nếu muốn đưa TTS thành thành phần bắt buộc của gói phát hành sau này, cần chốt phiên bản và thử riêng; hiện README nêu rõ nó tuỳ chọn.

## 7. Bàn giao trước push

T12/T13 đã hoàn thiện theo hai tiêu chí test/build và quy trình chạy local có thể tái lập trong phạm vi kiểm chứng. Đọc README và report này để review trước khi commit/push. Không có thao tác push, deploy hoặc thay đổi remote trong lần thực hiện này.
