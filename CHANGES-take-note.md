# Thay đổi: TAKE NOTE cho trắc nghiệm và IELTS (+ gộp bản vá "IELTS xem lại đủ đề + giờ riêng")

## Gộp
Bản này = `tu-luyen-thi-cntt-utc-mnha-DA-SUA` (đã gồm toàn bộ file trong `CHI-CAC-FILE-DA-SUA`: IELTS xem lại đủ đề như trắc nghiệm, đếm giờ chung / riêng từng phần A-B-C) + Take note. Xem `CHANGES-ielts-xem-lai-va-gio.md` cho phần cũ.

## Take note là gì
- **Bôi đen chữ** trong bài đọc IELTS (passage, hướng dẫn, đề Writing, nhóm câu hỏi) hoặc trong trắc nghiệm (dữ kiện dùng chung của câu hỏi chùm, đề câu hỏi) → hiện thanh nhỏ: chọn 1 trong 4 màu highlight (vàng / xanh lá / hồng / xanh dương) hoặc **📝 Ghi chú** để viết thêm.
- Nút nổi **📝 Take note (n)** ở góc phải dưới: xem / sửa / xoá mọi ghi chú, thêm ghi chú tự do (gắn với phần đang làm), bấm trích dẫn để nhảy tới chỗ đã highlight, đổi màu. Bấm vào chỗ đã highlight cũng mở ghi chú tương ứng.
- Highlight còn nguyên khi chọn đáp án, đổi câu, đổi Part / kỹ năng.
- **Lưu nháp** theo máy (localStorage, 7 ngày): tải lại trang không mất. Làm lại bài / nộp xong thì xoá nháp.
- **Khi nộp**: toàn bộ Take note gửi kèm và lưu trong bài nộp (`submission.notes`).
- **Sau khi nộp**: thẻ "📝 Take note của bạn (n)" hiện ngay dưới điểm (trang kết quả lúc vừa nộp **và** trang chi tiết bài nộp `#/submission/<id>`), gom theo bài đọc / câu; highlight được vẽ lại trên bài đọc, dữ kiện chùm, đề câu hỏi để ôn lại. Bấm trích dẫn → nhảy tới chỗ đó.
- Dùng được cả bài làm qua link chia sẻ. Take note là **riêng tư**: chủ bài xem bài của người làm KHÔNG thấy notes (`sharedSubmission` lược bỏ).

## File
- **Mới**: `frontend/legacy/takeNote.js` (module dùng chung), `frontend/css/take-note.css` (dùng biến màu theme → tự sáng/tối), `backend/test/e2e-take-note.js` (Playwright), file này.
- **Sửa frontend**: `legacy/quizTake.js`, `legacy/ieltsTake.js`, `legacy/ieltsReview.js`, `js/pages/quizResult.js`, `js/pages/quiz.js`, `js/pages/ielts.js`, `index.html` (nạp CSS).
- **Sửa backend**: `services/validate.js` (`sanitizeNotes`: tối đa 80 mục, quote ≤ 600, ghi chú ≤ 2000 ký tự, ~60KB, màu lạ → vàng), `services/content.js` (`submit` + `submitShared` lưu `notes`; `sharedSubmission` lược bỏ), `test/run.js` (+ kiểm tra notes ở trắc nghiệm, IELTS chia sẻ, riêng tư).

## Kiểm thử đã chạy
- `node test/run.js` → **102 đạt, 0 lỗi**.
- `node test/e2e-take-note.js` (Chromium thật + backend giả GitHub): highlight / ghi chú / ghi chú tự do, đếm số mục, giữ highlight khi chọn đáp án và đổi câu, khôi phục sau tải lại, nộp → thẻ Take note ở kết quả + máy chủ lưu đủ + trang bài nộp vẽ lại highlight, IELTS tương tự, chế độ tối, không lỗi console.
- `node --check` các file `legacy/*.js`, `js/pages/*.js`.
- CHƯA thử: với backend Vercel + GitHub thật; trên điện thoại thật (chạm giữ để chọn chữ — đã hỗ trợ `touchend`, chưa thử máy thật); bài IELTS có audio (Take note không đụng tới phần audio).

## Lưu ý kỹ thuật
- Vị trí highlight = độ lệch ký tự trong `textContent` của vùng `data-tn-zone` + nguyên văn đoạn trích; nếu đề đổi nhẹ thì tự tìm lại theo nguyên văn, không tìm được thì chỉ hiện trong danh sách.
- Trắc nghiệm: highlight được vẽ SAU khi MathJax vẽ công thức để không cắt ngang `$…$`. Không cho highlight trong phần đáp án chọn (tránh bấm nhầm đổi đáp án).
- Phần đề IELTS ở trang xem lại: highlight vẽ lại cho passage / hướng dẫn / ghi chú Part / đề Writing; các nhóm câu hỏi chỉ hiện trong danh sách (vì ở trang xem lại câu hỏi được dựng lại theo từng câu).
- Chỉ làm ở bản `tu-luyen-thi-cntt-utc-mnha` (bản đang chạy trên GitHub Pages). Bản chính `temp/` (Express) không đổi.
