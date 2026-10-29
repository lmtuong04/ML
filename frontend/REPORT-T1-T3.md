# Báo cáo hoàn thiện frontend T1–T3

Ngày: 28/10/2026.

## Rà soát lại theo yêu cầu — 28/10/2026

Kết luận: **đủ T1, T2 và T3** theo bảng nhiệm vụ và yêu cầu chi tiết ban đầu.
Không phát hiện lỗi chặn nghiệm thu trong phạm vi này. Lần rà soát này chỉ cập nhật
báo cáo, không sửa mã ứng dụng/backend, không chạy lệnh Git.

| Task | Bằng chứng kiểm tra lại | Kết luận |
| --- | --- | --- |
| T1 — Khởi tạo Vite | Frontend chạy ở cổng 5173; Edge headless render h1 tiếng Việt, html lang vi và title đúng. package.json nằm trực tiếp trong frontend. Không còn App.css, src/assets hoặc public/icons.svg. | Đạt |
| T2 — Kết nối backend | Trình duyệt chạy ứng dụng và hiển thị JSON health thật trong pre, status ok và model_loaded true. curl qua /api/health cũng trả JSON; proxy có rewrite bỏ /api. | Đạt |
| T3 — API và kiểu dữ liệu | Đọc lại types.ts, client.ts và client.test.ts, đối chiếu với app.py/models.py; chạy lại đúng 6 test thành công, có predict thành công và HTTP 400. | Đạt |

Kết quả chạy lại trong đợt rà soát:

```text
node -v             -> v24.22.1
npm.cmd test        -> Test Files 1 passed (1), Tests 6 passed (6)
npm.cmd run build   -> tsc -b && vite build, 17 modules transformed, built in 279ms
npm.cmd run lint    -> exit code 0
GET /api/health     -> status: ok, model_loaded: true, đủ detector và classifier
POST /api/predict   -> HTTP/1.1 400 Bad Request
                       {"detail":"File phải là ảnh (jpg, png, ...)"}
```

Các yêu cầu chi tiết cũng đã đối chiếu lại: API_BASE mặc định /api; FormData field file;
không tự đặt Content-Type; xử lý 400/422/500 và lỗi mạng status 0; giữ AbortError;
App dùng AbortController, loading, role alert, pre JSON; types có top5 và det_confidence;
test dùng stubGlobal và unstubAllGlobals; có test/test:watch; có lockfile và .env.example;
không có .env; ignore có node_modules/dist/.env/.venv/*.zip; TypeScript bật
erasableSyntaxOnly và verbatimModuleSyntax, dùng import type cho kiểu.

Sáu test gồm: predict thành công với P.131a level 2, lỗi 400, lỗi 422 dạng mảng,
lỗi 500 không phải JSON, lỗi kết nối và getHealth thành công.

Kiểm tra mutation đổi file thành image và npm install đã thực hiện thành công trong
các lượt trước, bằng chứng ghi bên dưới; không lặp lại mutation trong lần rà soát này
để tránh thay đổi tạm mã đang được dev server của người dùng phục vụ.

Lưu ý sử dụng: PowerShell trên máy này chặn npm.ps1, nên gọi npm.cmd trong thư mục
frontend. Đây là vấn đề cách gọi lệnh, các script của project vẫn hoạt động.
Giao diện có thêm trạng thái backend theo T3; màu nền theo light/dark của hệ thống,
đúng cấu hình color-scheme được yêu cầu. Chưa có UI upload/bbox vì ngoài T1–T3.

**Trạng thái server hiện tại:** backend 8000 và frontend 5173 đã chạy sẵn khi bắt đầu
rà soát và được giữ nguyên. Mô tả dừng server ở phần bàn giao bên dưới là lịch sử
của lần triển khai trước, không phải trạng thái sau lần rà soát này.

## Kết quả

T1–T3 đã được kiểm chứng trên repo local: Vite chạy được, trình duyệt hiển thị
tiêu đề và JSON health thật, proxy gọi đúng FastAPI, 6 unit test đạt,
build TypeScript + Vite và lint thành công.

Không chạy lệnh Git trong đợt thực hiện này; không tạo nhánh, stage, commit hoặc push.
Không sửa mã nguồn backend, không thêm giao diện upload hay vẽ bounding box.

## Đọc và đối chiếu trước khi sửa

- README gốc mô tả pipeline YOLO detector → classifier và các route API.
- `backend/src/app.py` xác nhận route không có `/api`, health có 4 trường,
  predict nhận field `file`, trả 400 với file không phải ảnh.
- `backend/src/models.py` xác nhận các trường trong SignDetection,
  bao gồm `det_confidence`, `bbox` và `top5`.
- Đọc toàn bộ mã nguồn frontend, cấu hình Vite, TypeScript, package, lint,
  ignore và ví dụ biến môi trường.
- Frontend có sẵn phần lớn T1–T3; không tạo lại project hoặc ghi đè mã đang đúng.

## Môi trường

Node trước đó là v20.19.5, không đáp ứng yêu cầu. Sau khi được cho phép nâng Node,
đã cài Node.js LTS chính thức bằng winget, bộ cài được winget xác minh hash:

```text
node -v
v24.22.1

npm -v
11.19.1
```

Node được nâng tại vị trí cài hệ thống hiện có. Không hạ phiên bản thư viện.

## Những file đã thay đổi

| File | Thay đổi |
| --- | --- |
| `frontend/package.json` | Thêm engines.node để ghi rõ yêu cầu Node. Giữ các scripts và dải phiên bản thư viện hiện có. |
| `frontend/package-lock.json` | Tạo bằng npm install, khóa dependency đã cài để tái lập môi trường. |
| `frontend/src/api/client.test.ts` | Dùng mock fetch có kiểu đúng thay cho ép kiểu kép qua unknown; kiểm tra số lần gọi predict và tham số getHealth. Vẫn đúng 6 test. |
| `frontend/index.html` | Bỏ tham chiếu favicon demo Vite. Giữ lang vi và title tiếng Việt. |
| `frontend/public/favicon.svg` | Xóa favicon demo Vite. |
| `frontend/.gitignore` | Bổ sung bỏ qua .env và .env.*, giữ ngoại lệ .env.example. Đây chỉ là sửa file cấu hình local, không chạy Git. |
| `frontend/README.MD` | Đã gộp toàn bộ hướng dẫn vào báo cáo này và xóa file README riêng theo yêu cầu. |
| `frontend/REPORT-T1-T3.md` | Báo cáo bàn giao và hướng dẫn chạy, cấu hình, kiểm thử frontend. |

`node_modules/` và `dist/` được tạo khi cài/build, đã nằm trong ignore.
Không tạo `.env`. File `.env.example` đã có đúng hai biến và được giữ nguyên.
`.gitignore` gốc đã có `.venv/` và `*.zip`, nên không cần sửa.
File `a.txt` có sẵn được dùng để kiểm tra HTTP 400, không bị thay đổi.

## T1 — Project Vite

- package.json nằm trực tiếp trong frontend, không lồng frontend/frontend.
- Giữ React + TypeScript, main.tsx, App.tsx và CSS tối giản đã đúng yêu cầu.
- App có tiêu đề tiếng Việt, trạng thái đang kiểm tra, role alert cho lỗi và pre cho JSON.
- Các file demo App.css, src/assets và public/icons.svg không tồn tại khi kiểm tra.
- Dev server khởi động tại http://localhost:5173 với strictPort, không tự đổi cổng.

## T2 — Kết nối backend

- Giữ defineConfig từ vitest/config, jsdom, cổng 5173 và proxy hiện có.
- `/api/health` được rewrite thành `/health` ở localhost:8000.
- Backend ban đầu chưa chạy. Đã khởi động bằng Python trong backend/.venv
  với PYTHONDONTWRITEBYTECODE=1 để tránh tạo bytecode trong backend.
- Backend tải model thật thành công; không thay model hoặc mock backend.
- Edge headless tải frontend thật, chạy React và render JSON health trong pre.

## T3 — Lớp API và kiểu dữ liệu

Giữ nguyên các triển khai đã đúng:

- WarningLevel 0/1/2; Sign, Top5Item, PredictResponse, HealthResponse khớp backend.
- API_BASE mặc định /api, getHealth và predict hỗ trợ AbortSignal.
- ApiError khai báo field status tường minh, tương thích erasableSyntaxOnly.
- FormData có field file và không tự đặt Content-Type.
- Đọc detail dạng chuỗi, mảng lỗi 422, fallback cho body không phải JSON.
- Lỗi fetch trở thành ApiError status 0; AbortError được chuyển tiếp.
- App hủy request khi cleanup, bỏ qua AbortError; import kiểu dùng import type.

Sáu test kiểm tra: predict thành công; 400; 422; 500 không phải JSON;
lỗi kết nối; getHealth thành công. Mock global được dọn bằng unstubAllGlobals.

## Bằng chứng kiểm tra

### Cài dependencies

```text
npm install
added 82 packages, and audited 83 packages in 44s
found 0 vulnerabilities
```

Lần chạy trong sandbox không tiến triển đã được dừng; lần chạy với quyền truy cập
registry/cache hoàn tất với exit code 0 như trên.

### Unit test

```text
npm test
RUN v5.0.5
Test Files  1 passed (1)
Tests       6 passed (6)
```

### Build và lint

```text
npm run build
tsc -b && vite build
vite v8.3.5 building client environment for production...
17 modules transformed.
dist/index.html                   0.42 kB
dist/assets/index-CWoNfv5q.css     0.31 kB
dist/assets/index-GZA26p8a.js    220.73 kB
built in 394ms

npm run lint
oxlint
```

Cả build và lint đều exit code 0.

### Proxy với backend thật

```text
curl.exe http://localhost:5173/api/health
{"status":"ok","model_loaded":true,"detector":"C:\\Users\\admin\\Desktop\\workspace\\ML\\backend\\models\\detector\\best.pt","classifier":"C:\\Users\\admin\\Desktop\\workspace\\ML\\backend\\models\\classifier\\best.pt"}

curl.exe -i -F "file=@a.txt" http://localhost:5173/api/predict
HTTP/1.1 400 Bad Request
content-type: application/json
{"detail":"File phải là ảnh (jpg, png, ...)"}
```

### Kiểm tra trình duyệt

Edge headless trả DOM đã render với html lang vi, title tiếng Việt,
h1 “Hệ thống nhận diện biển báo giao thông” và pre chứa status ok,
model_loaded true cùng đường dẫn hai model. Điều này xác nhận request từ
ứng dụng trong trình duyệt đã đi qua proxy và đọc được JSON thật.

### Thử làm sai để kiểm chứng test

Tạm đổi `body.append('file', file)` thành `body.append('image', file)`:

```text
Tests  1 failed | 5 passed (6)
AssertionError: expected null to be File{}
```

Test thất bại đúng ở kiểm tra FormData.get('file'). Đã khôi phục client.ts bằng
bytes gốc trong finally và chạy lại:

```text
Test Files  1 passed (1)
Tests       6 passed (6)
```

## Trạng thái bàn giao và bước tiếp theo

Đã dừng backend và Vite do tôi khởi động để kiểm tra. Có thể chạy lại theo phần hướng dẫn ở cuối tài liệu này.
Nếu terminal/VS Code cũ vẫn nhận Node 20, mở lại terminal/ứng dụng rồi chạy node -v.

Các kiểm tra thuộc T1–T3 đã đạt. Chưa thực hiện upload ảnh nhận diện thật hoặc vẽ bbox
trên frontend vì nằm ngoài phạm vi. Không sửa lỗi backend khi content_type rỗng.
Proxy hiện tại dành cho dev server; khi triển khai bản build cần cấu hình reverse proxy.
Mọi thay đổi mã nguồn đang ở local để bạn xem xét bước tiếp theo.

## Hướng dẫn chạy frontend và kết nối backend

React + TypeScript + Vite. Giao diện MVP hiển thị tiêu đề, trạng thái kiểm tra backend,
JSON health khi thành công và thông báo có `role="alert"` khi gặp lỗi.
Chưa có giao diện upload ảnh hoặc vẽ bounding box.

### Yêu cầu

- Node.js 22 từ 22.22.2 hoặc Node.js từ 24.15.0; khuyến nghị Node 24 LTS.
- Backend FastAPI chạy ở cổng 8000 để kiểm tra kết nối thực tế.
- Unit test dùng mock fetch, không cần backend hay trọng số model.

### Chạy local

Trong terminal backend, từ thư mục gốc repo (sau khi đã cài môi trường Python):

```powershell
cd backend/src
uvicorn app:app --port 8000
```

Trong terminal khác, từ thư mục `frontend/`:

```powershell
npm install
npm run dev
npm test
npm run build
```

`npm run dev` giữ terminal để chạy server; dùng terminal khác cho test/build,
hoặc nhấn Ctrl+C trước khi chạy lệnh tiếp theo. Mở http://localhost:5173.
`npm run build` chạy TypeScript rồi đóng gói vào `dist/`.
Có thể dùng `npm run test:watch` để chạy test khi sửa mã và `npm run lint` để lint.

#### PowerShell báo lỗi npm.ps1

Nếu gặp `npm.ps1 cannot be loaded because running scripts is disabled`,
gọi `npm.cmd` thay cho `npm`. Không cần đổi execution policy của PowerShell.
Chạy từ đúng thư mục chứa `frontend/package.json`:

```powershell
cd C:\Users\admin\Desktop\workspace\ML\frontend
npm.cmd install
npm.cmd run dev
```

Tương tự, dùng `npm.cmd test` và `npm.cmd run build` để kiểm tra.
Việc mở file frontend trong VS Code không tự chuyển thư mục của terminal;
chạy `Get-Location` để xem thư mục hiện tại.

### Kết nối API

Mặc định trình duyệt gọi `/api/health` và `/api/predict`.
Vite proxy tới `http://localhost:8000`, bỏ tiền tố `/api` vì FastAPI chỉ có
`/health` và `/predict`. Không cần tạo `.env` để chạy với mặc định.
`.env.example` ghi lại hai biến cấu hình; không đưa `.env` vào Git.

Để đổi backend trong PowerShell trước khi chạy Vite:

```powershell
$env:VITE_BACKEND_URL = 'http://localhost:8000'
$env:VITE_API_BASE = '/api'
npm run dev
```

`VITE_BACKEND_URL` được đọc từ môi trường của tiến trình Vite;
`VITE_API_BASE` là tiền tố URL phía trình duyệt. Khởi động lại Vite sau khi đổi.
Proxy này phục vụ phát triển local; bản build cần reverse proxy `/api` khi triển khai.

### Kiểm tra kết nối thực tế

Khi backend và frontend cùng đang chạy, từ thư mục gốc repo:

```powershell
curl.exe http://localhost:5173/api/health
curl.exe -i -F "file=@a.txt;type=text/plain" http://localhost:5173/api/predict
```

`a.txt` là file văn bản kiểm tra ở gốc repo. Lệnh đầu trả JSON health;
lệnh sau trả HTTP 400 với thông báo `File phải là ảnh (jpg, png, ...)`.
Trong Console trình duyệt ở trang frontend có thể chạy:

```js
await fetch('/api/health').then((response) => response.json())
```

### Lớp API và kiểm thử

- `src/api/types.ts`: kiểu health, kết quả nhận diện, biển báo, top5 và mức cảnh báo 0/1/2.
- `src/api/client.ts`: `getHealth`, `predict`, `ApiError`; hỗ trợ AbortSignal.
- `predict` gửi FormData với field `file`, không tự đặt Content-Type.
- HTTP 400/422 đọc `detail`; lỗi không phải JSON dùng thông báo HTTP;
  lỗi kết nối có status 0; AbortError được giữ nguyên.
- `src/api/client.test.ts`: đúng 6 test cho predict thành công, 400, 422, 500,
  lỗi kết nối và getHealth thành công. Mock globals được dọn sau từng test.

Giữ `package-lock.json` và `.env.example` cùng mã nguồn; bỏ qua `node_modules/`,
`dist/`, `.env`, `.venv/` và `*.zip`.
