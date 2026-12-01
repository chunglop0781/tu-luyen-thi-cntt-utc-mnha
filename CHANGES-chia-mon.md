# Ghi chú — Chia trang xáo trộn theo từng môn (tu-luyen-thi-cntt-utc-mnha)

Giống bản luyen-thi:

- `#/quiz-shuffle` — **danh sách môn dạng thẻ** (có ô tìm), mỗi thẻ có trạng thái (cả môn / một số bài / chưa bật)
  và nút **🗑 Xoá xáo trộn môn**. Mục "Cài đặt còn sót" cho môn / bài đã bị xoá.
- `#/quiz-shuffle/<tên môn>` — **trang riêng của môn**: "Đang áp dụng" có **🗑 Xoá xáo trộn của môn**
  (gỡ cả cài theo môn lẫn từng bài) và **🗑 Xoá xáo trộn của bài**; bên dưới là chọn phạm vi + danh sách bài + Lưu.
- Link cũ `#/quiz-shuffle?subject=<tên>` tự chuyển sang trang riêng của môn.

## File đã sửa
- `frontend/js/pages/quiz.js`: `quizShufflePage` (danh sách môn), `quizShuffleSubjectPage` (mới), `loadShuffleState` (dùng chung).
- `frontend/js/app.js`: thêm route `#/quiz-shuffle/<môn>`, nút menu "🔀 Xáo trộn" sáng ở cả trang con.
- `frontend/css/quiz-shuffle.css`: kiểu thẻ môn.

Cài đặt vẫn lưu ở localStorage như cũ (cùng khoá, trang làm bài không phải sửa). Chưa chạy thử trên trình duyệt thật; đã kiểm tra cú pháp JS.
