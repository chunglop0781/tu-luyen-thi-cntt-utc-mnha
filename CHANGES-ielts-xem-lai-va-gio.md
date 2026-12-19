# Thay đổi: IELTS xem lại đủ đề + đếm giờ riêng từng phần

## 1. Trang bài nộp IELTS hiện ĐỦ ĐỀ như trắc nghiệm
Trước: chỉ có bảng "Câu / Bạn trả lời / Đáp án / Điểm", không thấy câu hỏi.
Nay (`frontend/legacy/ieltsReview.js`, nối vào `ieltsView` trong `frontend/js/pages/ielts.js`):
- **Kết quả**: điểm, điểm từng kỹ năng, chip Đúng / Sai / Chưa làm / Writing, thời gian làm.
- **Bản đồ câu hỏi** theo từng kỹ năng A/B/C (ô hiện số câu + đáp án đã chọn), bấm để nhảy tới câu; bộ lọc Tất cả / Sai / Chưa làm / Đúng / Writing.
- Từng kỹ năng › Part/Passage › dạng bài › **từng câu**: nội dung câu hỏi, đáp án bạn chọn (tô đỏ nếu sai), **đáp án đúng**, **giải thích**.
  - Trắc nghiệm A/B/C/D, True/False/Not Given, Matching (hiện cả nội dung lựa chọn), Trả lời ngắn, Điền chỗ trống (vẽ lại đúng form/notes, ô điền tô xanh/đỏ kèm đáp án đúng).
  - Bài đọc (passage) và lời thoại (transcript) mở/gập xem lại được.
  - **Writing (tự luận)**: đề bài, bài làm + số từ, điểm AI + nhận xét, bài mẫu.
- Không cần sửa dữ liệu cũ: bài nộp IELTS đã lưu sẵn `snapshot.ielts` (đề + đáp án). Bài nào thiếu snapshot thì tự rơi về bảng cũ.

## 2. Thời gian: chung hoặc riêng từng phần
Trong trình soạn IELTS, mục "Thời gian làm bài" có 3 lựa chọn:
- **Đếm giờ chung cả bài** (mặc định, như cũ). Khi chọn: các ô "Thời gian riêng" của A/B/C bị khoá.
- **Đếm giờ riêng từng phần (A, B, C…)**: nhập số phút ở từng kỹ năng; ô thời gian chung bị khoá. Thời gian cả bài = tổng.
- **Không đếm giờ**.

Khi làm bài ở chế độ riêng: mỗi phần có đồng hồ riêng (hiện "A · 19:30"), chỉ chạy khi đang ở phần đó. Hết giờ phần nào thì phần đó **bị khoá (chỉ xem)** và tự chuyển sang phần kế tiếp; hết giờ mọi phần thì khoá cả bài và nhắc nộp. Writing vẫn tạm dừng đồng hồ khi chưa kết nối AI. Bài cũ chưa có thiết lập này tự coi là "chung".

## File đã sửa
- backend: `src/services/ielts/index.js` (timerMode + duration từng kỹ năng, đưa vào view cho người làm), `src/services/validate.js` (kiểm tra, duration cả bài = tổng), `test/run.js` (+1 ca test, 102 đạt)
- frontend: `js/pages/ielts.js`, `legacy/ieltsEditor.js`, `legacy/ieltsTake.js`, `legacy/ieltsReview.js` (mới), `css/ielts.css`

## Triển khai
Phải đưa **cả backend (Vercel)** lẫn **frontend (GitHub Pages)** lên thì mới đủ: backend lưu/trả thời gian riêng từng phần, frontend hiển thị.
