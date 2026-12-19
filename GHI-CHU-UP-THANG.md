# Ghi chú: up thẳng (ảnh, audio) và cách thêm loại file mới

Máy chủ (Vercel) giới hạn payload khoảng 4,5MB và băng thông, nên file lớn **không đi qua máy chủ khi up**:
trình duyệt tự mã hoá rồi PUT thẳng lên repo GitHub riêng tư.

## Luồng
1. `POST /api/images/direct-init` `{ size, mime }` (ảnh) hoặc `{ size, kind: 'audio' }` (1 khung audio).
   Backend trả khoá riêng của tài khoản, token tạm GitHub App (1 giờ, 1 repo, Contents), đường dẫn và phiếu.
2. Trình duyệt mã hoá AES-256-GCM, AAD = uid: `[UTC3][iv 12][tag 16][ciphertext]`,
   plain = `[độ dài mime][mime][bytes]` (audio: độ dài mime = 0).
3. `PUT` lên api.github.com.
4. `POST /api/images/direct-done` `{ ticket }`: backend đọc lại, giải thử, sai thì xoá.

Lỗi hạ tầng hoặc chưa cấu hình App → tự gửi qua máy chủ (`POST /api/images`, `POST /api/ielts-audio`).

## Cần cấu hình
- `ENCRYPTION_KEY` (bắt buộc, đổi là mất hết ảnh/audio cũ).
- `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY`: thiếu thì **mọi file vẫn đi qua máy chủ**.
  Xem `HUONG-DAN-CAI-DAT.md`, mục "Up ảnh thẳng". Kiểm tra: `/api/health` có `"directImages": true`
  (cờ này dùng cho cả audio).

## Giới hạn
- Audio: khung 2MB, tối đa 40 khung (80MB) mỗi file; 300 lượt khung/giờ.
- Chỉ đường **up** đi thẳng. Khi **nghe**, từng khung bản mã vẫn tải qua backend (repo private) nhưng
  backend KHÔNG giải mã: trình duyệt xin khoá (`/api/image-key`, đề chia sẻ: `/api/shares/:sid/key`) rồi tự giải mã.
- Up thẳng xong mà `direct-done` lỗi thì file có thể nằm lại trong repo (rác, không ai tham chiếu).

## Thêm loại file mới (ví dụ PDF, video)
1. `backend/src/services/images.js`: thêm `kind` trong `directInit` (giới hạn size) và kiểm tra trong `directDone`;
   thêm hàm tải về nếu cần.
2. `backend/src/app.js`: hạn mức cho `kind` mới, route tải về (và route chia sẻ nếu cần).
3. `frontend/js/api.js`: viết hàm gọi `uploadDirect(blob, mime, { kind })`, kèm đường dự phòng.
   File > vài MB thì cắt khung như `frontend/legacy/ieltsAudio.js`.
4. Nhớ đưa id file vào `item.images` để xoá bài thì xoá file và chia sẻ đọc được.
5. Thêm ca test trong `backend/test/run.js`.

## IELTS: tình trạng
- Đã có chia sẻ bài và phân tích AI (phân tích chỉ cho câu Listening/Reading).
- Đề cương mẫu **không kèm đáp án Listening**: phải điền trước khi lưu.
