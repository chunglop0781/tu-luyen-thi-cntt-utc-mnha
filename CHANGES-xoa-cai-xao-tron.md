# Ghi chú — Mục "Môn / bài đã cài xáo trộn" (tu-luyen-thi-cntt-utc-mnha)

Trang `#/quiz-shuffle` có thêm mục đầu trang **"✓ Môn / bài đã cài xáo trộn"** để xoá thủ công khi không muốn xáo trộn nữa.

- **Môn là mục cha, bài là mục con.**
  - Cài theo **môn** → hàng môn có nút **🗑 Xoá cài của môn**; các bài bên dưới ghi "xáo trộn theo cài đặt của môn".
  - Cài theo **từng bài** → môn là nhóm, mỗi bài có nút **🗑 Xoá cài của bài**.
  - Bài đã bị xoá nhưng cài đặt còn sót → nhóm "❓ Bài không còn tồn tại" có nút xoá.
- Xoá chỉ gỡ cài xáo trộn (lưu ngay vào localStorage), **không xoá môn hay bài**. Có hộp xác nhận; phần chọn môn/bài bên dưới tự cập nhật theo.

## File đã sửa
- `frontend/js/pages/quiz.js` (`quizShufflePage`): thêm `drawApplied`, `removeSubjectSetting`, `removeLessonSetting`.
- `frontend/css/quiz-shuffle.css`: kiểu cho mục mới (theo biến màu, hợp chế độ Sáng/Tối).

## Lưu ý
Cài đặt xáo trộn bản này vẫn lưu ở localStorage từng tài khoản/trình duyệt. Chưa chạy thử trên trình duyệt thật; đã kiểm tra cú pháp JS.
