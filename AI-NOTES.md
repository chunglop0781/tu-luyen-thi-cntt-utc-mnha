# Ghi chú cho AI / người sửa code sau này

Đọc file này TRƯỚC khi sửa frontend hoặc backend.

## 0. QUY TẮC GIAO FILE — làm TỰ ĐỘNG, không chờ chủ dự án nhắc
Chủ dự án có **2 bản zip**: `luyen-thi-cntt-utc-mnha.zip` (bản chính, thư mục gốc trong zip là `temp/`, ghi chú ở `temp/AI-NOTES.md`) và **bản này** `tu-luyen-thi-cntt-utc-mnha.zip` (thư mục gốc `tu-luyen-thi-cntt-utc-mnha/`).
Sau MỖI lần sửa code xong (dù nhỏ, dù chỉ sửa ở một bản), **tự đóng gói và đưa lại ĐỦ CẢ 2 file zip đầy đủ** bằng `present_files` — không đưa file lẻ / bản vá, không hỏi lại. Đóng gói giữ nguyên cấu trúc cũ, không kèm `node_modules`: `zip -qr <tên>.zip <thư-mục-gốc> -x '*/node_modules/*'`. Ghi rõ đã sửa gì, test nào đã chạy, phần nào chưa kiểm thử với dịch vụ thật.
Bản này **không có** Cloudinary / vẽ tay / ảnh kiểm duyệt (mục 1) — tính năng "up ảnh thẳng Cloudinary → GitHub" chỉ làm ở bản chính, đừng chép sang đây nếu chủ dự án không yêu cầu.

## 1. KHÔNG thêm tính năng "vẽ tay" vào bài tự luận
Chủ dự án **đã chủ động bỏ** các phần sau của bản cũ `luyen-thi-cntt-utc-mnha` — đừng thêm lại, đừng "làm cho đủ bộ":
- Tab **"🎨 Vẽ tay (JS Paint)"** (`drawingPad.js`, `drawing-pad.css`, `drawingService`, `drawingUpload.controller`)
- **Tải ảnh viết tay → chuyển thành nét vẽ** (`photoToPaint.js`)
- **Tải PDF bài làm → ảnh** (`pdfToImage.js`)
- Mọi luồng nộp bài tự luận bằng **ảnh** (kiểm duyệt ảnh Cloudinary, AI đọc ảnh bản vẽ…)

Bài tự luận hiện chỉ có **một tab "⌨️ Nhập chữ"**, nộp là văn bản (`text`, tối đa 30000 ký tự). Backend cũng chỉ nhận `text`.

## 2. Frontend: COPY từ bản cũ, đừng "làm giống"
Khi cần một màn hình có sẵn ở bản cũ (`views/*.pug`, `public/js/*.js`, `public/css/*.css`):
- Chuyển **nguyên** markup / CSS / JS sang đây (như `legacy/quizTake.js`, `legacy/quizEditor.js`, `css/quiz-exam.css`, `scoreChart.js`), chỉ thay chỗ gọi máy chủ bằng API của bản này (`js/api.js`).
- Không tự thiết kế lại giao diện từ ảnh chụp — làm "giống" từng gây lỗi hiển thị (ví dụ đề bài bị giãn dòng).
- Bản cũ render HTML đề bài thẳng, nên HTML đề (`item.prompt`) phải hiển thị bằng `richOrHtml()` / `safeHtml()` trong `js/ui.js` (giữ bảng, căn lề `text-align`, `colspan/rowspan`). CSS `.rich.html` **phải** là `white-space: normal`; chỉ văn bản thường mới `pre-wrap`.

## 3. "Lịch sử làm bài" (chia sẻ)
- Nút nằm **ngay dưới thanh chuông báo hết giờ** (`js/historyBtn.js`, dùng cho cả trắc nghiệm và tự luận).
- Chủ bài → "Lịch sử làm bài của tất cả sinh viên": thấy **tên + điểm + thời gian** từng người, có ô tìm theo tên, và bấm **"👁 Xem chi tiết"** (hoặc bấm chấm trên biểu đồ) để mở bài làm của họ ở `#/s/<sid>/submission/<id>` (chỉ đọc, giống admin xem `/submissions/:id` ở luyen-thi).
- Người làm → "Lịch sử làm bài của tôi": bảng + xem chi tiết CHỈ của chính mình. Trên **biểu đồ** thấy thêm điểm của mọi người khác **ẩn danh** (chấm mờ, tooltip "Bạn khác (ẩn danh)"; backend không gửi `n`/`id`/`by`/uid). **Điểm của chủ bài** (bài chủ tự làm sau khi bật chia sẻ) cũng nằm trong số đó, không phân biệt với sinh viên. Khi người làm mở lịch sử, backend tự bù bài cũ của chủ bài (`backfillOwner` với tên trống; chủ bài mở lịch sử sau sẽ được điền tên).
- Bài **chủ bài tự làm** trên bài của mình (sau khi bật chia sẻ) cũng được ghi vào lịch sử chia sẻ (`submission.inShare = <shareId>`, `content.joinOwnShare`; bài cũ được bù khi mở lịch sử / mở chi tiết bài).
- Bài đã nộp vào bài chia sẻ (`shareId` hoặc `inShare`) **không xoá được** (403 `SHARED_LOCKED`; frontend ẩn nút xoá).
- Backend: `GET /api/shares/:sid/history` (`content.sharedHistory`) lo phần phân quyền; `GET /api/shares/:sid/submissions/:id` (`content.sharedSubmission`, chỉ chủ bài) trả bài nộp đã lược ghi chú riêng / điểm tự chấm / tên prompt.
- **Trang chi tiết bài nộp tự luận** (`js/pages/submissionDetail.js` + `css/sub-detail.css`) là bản **chép nguyên** `views/student/submission-detail.pug` của luyen-thi (cùng thứ tự khối, icon lucide vẽ inline). `submission.js` chỉ nối thêm các khối thao tác (tự chấm, chấm AI) bên dưới. Muốn đổi giao diện trang này thì sửa 2 file đó, không viết lại kiểu khác. Màu tối khai báo bằng biến trong `sub-detail.css` (không qua `gen_dark.py`).

## 4. Tên AI + ô chọn AI có tìm kiếm
- **Tên AI** = tên người dùng tự đặt / sửa cho key của từng nhà cung cấp (Cài đặt → Nhà cung cấp AI → ô "Tên AI"). Lưu ở kho key riêng tư: `vault.names[<providerId>]`, đọc ra `vault.items[id].name` (tối đa 60 ký tự, để trống = xoá tên). Bài tự luận được chấm sẽ ghi `ai.keyName` để biết sau này AI nào đã chấm.
- **Ô chọn AI / model có tìm kiếm** là bản **chép nguyên** `public/js/subjectPicker.js` + `public/css/subject-picker.css` của luyen-thi (`legacy/subjectPicker.js`, `css/subject-picker.css`). Dùng qua `js/aiName.js` (`pickerAttrs`, `aiTitle`, `enhancePickers`). Chữ trong ô chọn là "Tên AI — Nhà cung cấp" nên gõ tên nào cũng tìm ra. Đừng viết lại bộ chọn khác.

## 5. Bẫy đã gặp (đừng lặp lại)
- **`legacy/*.js` là ES module**: `'use strict'` đặt trong hàm có **tham số mặc định** (`function f(a, b = {}) { 'use strict'; … }`) là *SyntaxError* → cả web trắng vì `app.js` import tĩnh. Không thêm `'use strict'` vào các hàm `mount…`; chỉnh xong chạy `node --check` (đổi tên .mjs) cho từng file legacy.
- **`import { x } from './quiz.js'` mà `x` không `export`** cũng làm hỏng cả ứng dụng (lỗi liên kết module). Sau khi sửa import/export nhớ kiểm tra lại.
- **DOM gốc `append / replaceChildren(null)` in ra chữ "null"** (hàm `h()` thì đã lọc). `ui.js` có lưới an toàn lọc null/false cho `append/prepend/replaceChildren`; vẫn nên viết `...(cond ? [node] : [])`.
- **Trang chạy trong SPA (đổi `#/…` không tải lại)**: mọi `document/window.addEventListener`, `setInterval`, đọc to… phải gỡ khi rời trang. Module legacy trả về hàm `dispose()` (flashcardStudy, quizTake, quizEditor dùng `_on(...)`), trang gọi qua `ctx.setCleanup`.
- **Độ rộng giống luyen-thi**: khung thường `max-width:1280px` (lề 16/24/32); trang làm bài (`.ep-page` tự luận: 1400px + `padding:0 4%`; `.exam-page` trắc nghiệm: `min(1500px, 100% − 28px)`) nằm ngoài khung đó — `app.js` tự thêm class `wide` cho `<main>` khi trang có `.exam-page`/`.ep-page`.

## 6. Cập nhật mới (giao diện tối/sáng, OTP, tự luận, chia sẻ AI key)
- **Tự luận**: CSS trang làm bài **chép nguyên** từ `luyen-thi-cntt-utc-mnha/views/student/lesson.pug` sang `frontend/css/essay.css` (thêm tiền tố `.lesson-page` vào selector; bỏ phần vẽ tay). `js/pages/practice.js` dùng đúng class/markup của bản cũ (`.ai-bar`, `.lesson-layout`, `.panel`, `.writing-input`, `.audio-bar`…). Không viết lại CSS "giống giống" — sửa giao diện thì sửa `essay.css`.
- **Khoá tua chuông báo hết giờ**: `js/alarmSeekLock.js` (dùng cho chuông ở trang tự luận và `legacy/quizTake.js`). Chuông vẫn phát lặp nhưng kéo thanh tua / đổi tốc độ đều bị đưa về vị trí cũ; trước khi chủ động đặt `currentTime` phải gọi `lock.reset()`.
- **Sáng/Tối** (mặc định SÁNG): `js/theme.js` + `css/theme.css` (biến màu) + `css/theme-dark.css` (**tự sinh**: `python3 tools/gen_dark.py frontend css/style.css css/quiz-exam.css css/quiz-form.css css/flashcards.css css/subject-picker.css css/essay.css js/pages/quiz.js > frontend/css/theme-dark.css`). Sửa CSS gốc xong nhớ chạy lại lệnh này. Lựa chọn lưu ở `localStorage['utc.theme']`.
- **OTP**: mọi màn nhập OTP (đăng ký, quên mật khẩu) có khung nhắc kiểm tra Spam/Thư rác + toast sau khi gửi/gửi lại mã.
- **Chia sẻ AI key**: link `#/ai-key/<id-ai-key>?id=<id-user>`.
  - Chủ key bật chia sẻ ở Cài đặt → Nhà cung cấp AI (`POST /api/ai-key/:kid/share`). Mặc định TẮT.
  - Người nhận mở link (phải đăng nhập) → xem trước (`GET /api/ai-key/:kid?id=`, không lộ key) → `POST /api/ai-key/:kid/accept`: nhà cung cấp + key được sao chép, mã hoá lại bằng khoá của người nhận.
  - Bản nhận được đánh dấu `createdBy: "<id-user>"` (lưu trong `private/<uid>/vault.json` → `createdBy[<id>]`, hiện ra ở `/api/ai/providers` và `/api/me/vault`). Key có `createdBy` **không chia sẻ lại được** (403 `NO_RESHARE`) và không sửa được địa chỉ API (tránh chuyển key ra ngoài). Nếu người nhận dán API key riêng vào thì dấu `createdBy` được gỡ (key đó là của họ).
  - Tắt chia sẻ chỉ chặn người nhận MỚI; bản đã sao chép không bị thu hồi. Key Gemini nhận về luôn thành một mục Gemini riêng (id `gemini-xxxxx`, `kind:'gemini'`) — không đè key Gemini sẵn có của người nhận.
  - Test: `backend/test/run.js` → "chia sẻ AI key…".

## 7. Ô chọn model + bảo mật kết nối AI (bản vá mới)
- **Model KHÔNG dùng `<input list=datalist>` nữa** (danh sách gốc của trình duyệt là hộp đen, không tìm được). Dùng `modelSelect(p, saved)` trong `js/aiName.js` → `<select>` + `SubjectPicker` có tìm kiếm. Nhà cho phép model tự đặt (`allowCustomModel`) thì thêm `data-sp-custom`: gõ tên lạ → hiện mục "✏️ Dùng “…” (nhập tay)". Đã áp dụng ở Cài đặt AI, trang làm bài tự luận, chấm bài và phân tích. Đọc giá trị vẫn là `modelEl.value`.
- **SSRF / DNS-rebinding**: nhà kiểu OpenAI gọi qua `safeFetch` (`services/netguard.js`) — kiểm tra IP lúc kết nối thật, không theo chuyển hướng, giới hạn 2MB. Đừng đổi về `fetch` thường.
- Thông báo lỗi từ nhà cung cấp bị cắt 300 ký tự và che API key (`***`). `subscribeRegex` do người dùng nhập bị từ chối nếu có lặp lồng nhau (ReDoS) và chỉ chạy trên chuỗi ngắn.

## 8. Phiên đăng nhập, IP khách, nơi lưu key (bản vá bảo mật)
- **`auth.authenticate`** chỉ kiểm tra chữ ký + hạn JWT. **`auth.authenticateLive`** (trong `app.js` gọi qua `authedLive(ctx)`) còn tra `sessions/<uid>.json` xem `sid` còn sống không → đăng xuất / đổi mật khẩu / "đăng xuất mọi nơi" có hiệu lực NGAY, không đợi access token hết hạn (mặc định 60 phút). Dùng `authedLive` cho mọi route đụng tới key hoặc mật khẩu: `PUT /api/me/vault`, `/api/ai/providers*` (POST/PUT/DELETE), `/api/ai-key/*` (share/preview/accept), `/api/ai/test`, chấm/phân tích AI, đổi mật khẩu, đăng xuất mọi nơi, danh sách phiên. Route chỉ đọc dữ liệu thường vẫn dùng `authed` (đỡ tốn một lần đọc GitHub).
- **IP khách** (`ip(req)` trong `app.js`): ưu tiên `x-vercel-forwarded-for` / `x-real-ip` (Vercel tự ghi đè, khách không giả được); nếu không có thì lấy phần tử CUỐI của `x-forwarded-for`. KHÔNG lấy phần tử đầu — khách tự gửi header đó để giả IP và né giới hạn đăng nhập. Bộ giới hạn tốc độ nằm trong RAM của từng instance serverless nên chỉ là lớp giảm thiểu, không phải chốt chặn tuyệt đối.
- Đăng nhập: `identifier` / `password` cắt độ dài (254 / 72 byte) trước khi băm; thiếu hoặc sai kiểu → 401, không 500. Đổi mật khẩu bị giới hạn 8 lần / 10 phút mỗi tài khoản.
- `JWT_SECRET` và `ENCRYPTION_KEY` không được trùng nhau (`config.problems`).
- Key AI chỉ nằm trong `private/<uid>/vault.json` (AES-256-GCM, AAD = uid). Frontend không bao giờ nhận lại key (chỉ `keySet`). Refresh token vẫn nằm ở `localStorage` (GitHub Pages ↔ Vercel khác origin nên không dùng cookie HttpOnly được) → tuyệt đối không chèn HTML/JS không kiểm soát vào trang (luôn dùng `safeHtml()`).
- Test: `backend/test/run.js` → nhóm "Phiên đăng nhập & nơi lưu key".
- **Xoá từng phiên + tự xoá phiên không hoạt động (5 ngày)**: mỗi phiên trong `sessions/<uid>.json` có thêm `lastSeen` (giây). `lastSeen` được đặt khi đăng nhập và cập nhật khi `refresh` token (chỉ ghi nếu đã cũ ≥ 1 giờ để đỡ tốn commit). Phiên coi là "còn sống" khi `exp > now` VÀ `now − lastSeen ≤ SESSION_IDLE_DAYS` (mặc định 5 ngày, `cfg.sessionIdleSec`); phiên cũ chưa có `lastSeen` thì lấy `createdAt`. Phiên quá hạn bị loại khi: cấp phiên mới, mở danh sách phiên (`GET /api/me/sessions`, xoá thật khỏi kho), `refresh` (401 `SESSION_EXPIRED`), `authenticateLive`. Không cần cron riêng. `DELETE /api/me/sessions/:id` (`auth.revokeOne`) xoá một phiên theo id 8 ký tự; trả `current:true` nếu xoá chính phiên đang dùng → frontend tự đăng xuất. Test: `backend/test/run.js` → "Phiên đăng nhập & nơi lưu key".

## 9. Chấm / nhận xét AI chỉ THÊM, không ghi đè
- **Tự luận**: mỗi lần "Chấm bằng AI" thêm một mục vào `submission.aiGrades[]` (mỗi mục có `id`, `score`, `feedback`, `strengths`, `weaknesses`, `model`, `keyName`, `promptName`, `at`…). `submission.ai` vẫn là **lần chấm mới nhất** (điểm, biểu đồ, "chấm bởi" dùng nó). Bài cũ chỉ có `ai` → coi là lần chấm đầu. Tối đa `MAX_AI_GRADES` (20) lần / bài. Bài từ link chia sẻ vẫn chỉ chấm được MỘT lần.
- **Trắc nghiệm**: `aiAnalyses[]` vốn đã thêm-không-đè (tối đa 5 lần).
- Giao diện: `submissionDetail.js` hiện từng lần chấm (nhận xét + điểm mạnh/yếu); `submission.js` (`aiGradePanel`) liệt kê mọi lần chấm. `sharedSubmission` trả thêm `aiGrades` đã lược thông tin riêng. Đừng đổi lại thành `s.ai = ...` ghi đè.

- **Fix mất link ảnh sau khi up ảnh rồi Lưu** (`frontend/legacy/quizEditor.js`): cùng lỗi và cùng cách sửa như bản `temp/` (cờ `taDirty` + `keepImages()` thay cho so với `CFG.raw`). CHƯA thử trên trình duyệt thật.
- **Fix thẻ `<sup>/<sub>/<i>/<em>/<u>/<code>` hiện nguyên chữ** ở đề + đáp án: `frontend/legacy/quizTake.js` (`etxt`) và `frontend/js/pages/quizResult.js` (`hl`, dựng DOM đệ quy, không dùng innerHTML).

- **Cài đặt xáo trộn riêng cho Tự luyện thi**: thêm trang `#/quiz-shuffle` ở thanh điều hướng; chọn môn rồi bật toàn môn hoặc tick từng bài. Cấu hình lưu trong `localStorage` theo trình duyệt/tài khoản đang dùng, không thay đổi đề gốc. Khi làm bài, đảo câu trong từng phần, đảo thứ tự lựa chọn phần 1 và các ý phần 2; giữ ID gốc để chấm đúng và lưu thứ tự trong lượt làm để tải lại không đổi. Đã bỏ checkbox xáo trộn khỏi trang soạn đề; cấu hình chỉ nằm ở trang riêng.
- **Sửa lỗi xáo trộn**: xem CHANGES-xao-tron.md.

- **Trang "Bài của tôi" theo bố cục `/practice` của luyen-thi** (`frontend/js/pages/home.js` + `frontend/css/practice-list.css`, nạp trong `index.html` trước `theme.css`): tiêu đề "Luyện tập", thanh lọc (ô tìm không dấu + ô chọn môn có tìm kiếm `data-subject-picker` + loại + Tìm / Xoá lọc), lưới 1/2/3 cột, thẻ rounded-2xl có icon lucide inline, ô điểm tốt nhất (xanh/vàng/đỏ), nút "Làm bài" indigo full-width, phân trang 9 bài/trang; áp dụng cho tự luận, trắc nghiệm, flashcard và thẻ "được chia sẻ". Giữ nguyên Sửa / Lịch sử / Chia sẻ / Xoá. Màu tối dùng biến trong `practice-list.css` (không qua `gen_dark.py`). Đã kiểm tra Chromium thật với API giả (sáng/tối/điện thoại, tìm, lọc loại, phân trang); CHƯA thử với backend thật.
- Bản này vẫn KHÔNG có Slide; sửa font nhúng PPTX chỉ ở bản `temp/` (xem AI-NOTES của nó).

- **Nút "↻ Làm lại bài" khi đang làm trắc nghiệm** (`frontend/js/pages/quiz.js` thêm nút, `frontend/legacy/quizTake.js`, `frontend/css/quiz-exam.css`): xác nhận → dừng đồng hồ/chuông/bài nghe, xoá nháp (khôi phục đủ thời gian) rồi gọi `bridge.retry()` (xoá các khoá nháp + tải lại route) để làm từ đầu. Chưa thử trên trình duyệt thật.

## IELTS (chuyển từ bản chính, 12/17)
- Audio up THẲNG GitHub như ảnh (`direct-init` với `kind:'audio'`). Cách hoạt động + cách thêm loại file mới: [GHI-CHU-UP-THANG.md](GHI-CHU-UP-THANG.md).
- Item = `type:'quiz'`, `kind:'ielts'`, trường `ielts{sections…}`, `counts`, `images` (id ảnh + id khung audio để dọn khi xoá), `maxScore`. `getItem` trả thêm `view` (cho người làm, không có đáp án) và `editable`.
- Backend: `services/ielts/{index,fraction}.js` (dựng đề, chấm bằng phân số BigInt), `validate.sanitizeIelts`, `content.js` (submit nhánh ielts, `aiGradeIelts` chấm Writing bằng prompt 'essay' + `resolveAi` của người dùng, quy điểm 10 → `points` bằng phân số), `images.uploadBlob/fetchEnc`, route `POST /api/ielts-audio` (khung ≤ 3MB, mã hoá bằng khoá riêng của tài khoản) + `GET /api/ielts-audio/:id/enc` (CHỈ bản mã; trình duyệt tự giải mã). Speaking bảo trì. CHIA SẺ được: `studentItem` trả `view` (không đáp án), `submitShared` có nhánh ielts, audio chia sẻ qua `GET /api/shares/:sid/ielts-audio/:id/enc` + khoá `GET /api/shares/:sid/key` (chỉ khung nằm trong đề; trình duyệt giải mã bằng khoá chủ bài), Writing của người làm do AI chấm bằng key của họ + prompt 'essay' của chủ bài (`promptFor` nhận `itemType:'quiz'`). PHÂN TÍCH AI: `analysis.analyzeIelts` (chỉ câu chấm tự động Listening/Reading, mẫu prompt mặc định; trong content.aiAnalyze).
- Frontend: `js/pages/ielts.js` (trình soạn, làm bài, `ieltsView` cho trang bài nộp), `legacy/ielts{Editor,Take,Result,Audio}.js` (ES module; Take/Editor nhận `host` để gọi API), `legacy/ieltsFraction.js` + `legacy/ieltsPrompts.js` là script THƯỜNG nạp trong `index.html` (đặt `window.IeltsFraction/IeltsPrompts`). CSS `css/ielts.css`, `css/ielts-form.css`; logo `img/ielts-logo.png`; đề mẫu `data/ielts-de-cuong-1.json`.
- Đồng hồ: tạm dừng khi đang ở Writing mà AI chưa kết nối (`POST /api/ai/test`); sang Nghe/Đọc hoặc kết nối được AI thì chạy lại.
- Prompt chuyển đề → JSON dán thẳng vào trình soạn: `legacy/ieltsPrompts.js` (giữ đồng bộ với bản chính).
- Test: `backend/test/run.js` có 1 ca IELTS đầu-cuối (audio khung, lưu đề, làm bài, AI chấm Writing, phân tích AI, chia sẻ + audio chia sẻ, xoá bài xoá audio) → 100 đạt.

## Take note (trắc nghiệm + IELTS) — xem CHANGES-take-note.md
- Module dùng chung `frontend/legacy/takeNote.js` (`createTakeNote`, `renderNotesCard`, `highlightZones`) + `css/take-note.css` (biến màu theme, KHÔNG qua gen_dark.py). Vùng được highlight = phần tử có `data-tn-zone="<khoá ổn định>"` (+ `data-tn-label`); khoá: `c:<clusterId>`, `q:<questionId>` (trắc nghiệm); `p:/i:/n:<secId>:<partIdx>`, `g:<firstQuestionId>`, `w:<questionId>` (IELTS). Đổi khoá = mất vị trí highlight của bài nộp cũ → đừng đổi.
- Sau MỖI lần dựng lại nội dung phải gọi `tn.scan(rootEl)` (trắc nghiệm: gọi trong callback sau `typesetMath`). Module trả `dispose` của quizTake / ieltsTake phải gọi `tn.destroy()` (có listener trên `document`).
- Notes lưu ở `submission.notes[]` (`sanitizeNotes` trong `validate.js`), gửi trong body nộp bài (`notes`). Riêng tư: `sharedSubmission` bỏ `notes`. Nháp ở `localStorage['tn:<khoá bài>']`.
- Test: `backend/test/run.js` (notes) + `backend/test/e2e-take-note.js` (Chromium).



## Mã hoá / giải mã ẢNH + AUDIO: toàn bộ ở TRÌNH DUYỆT (như web luyen-thi)
- Mã hoá: trình duyệt (Web Crypto, AES-256-GCM, AAD = uid, bố cục `[UTC3][iv12][tag16][ct]`, plain = `[len mime][mime][bytes]`; audio mime rỗng).
- Giải mã: `frontend/js/api.js` → `fetchDecrypted(id, share, kind)` (kind `images` | `ielts-audio`), `imageUrl(id)` dùng lại. `legacy/ieltsAudio.js loadAudio` cũng dùng nó.
- Backend KHÔNG trả nội dung gốc nữa. Route: `GET /api/images/:id/enc`, `GET /api/ielts-audio/:id/enc`, `GET /api/image-key` (khoá riêng của chính mình + uid), chia sẻ: `GET /api/shares/:sid/{images|ielts-audio}/:id/enc` + `GET /api/shares/:sid/key` (khoá chủ bài; chỉ cấp cho người qua `loadShare`).
- Repo ảnh là PRIVATE nên bản mã vẫn đi qua backend (không giải mã); khoá chung UTC2 (ảnh cũ) không bao giờ gửi đi: `images.fetchEnc` bọc lại thành UTC3 trong RAM (không ghi lại). Server còn giải mã ở `directDone` (kiểm tra file vừa up) và `remove` (kiểm tra chủ) — chỉ để xác thực, không trả nội dung.
- Test: `fetchDecrypted/imageUrl` chạy code trình duyệt thật với Web Crypto của Node; helper `getImg/getAud` trong `test/run.js`.
