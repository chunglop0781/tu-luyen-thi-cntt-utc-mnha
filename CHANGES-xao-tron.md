# Ghi chú sửa lỗi — Cài đặt xáo trộn (tu-luyen-thi-cntt-utc-mnha)

## Lỗi đã sửa
- `frontend/js/pages/quiz.js` (`quizPracticePage`): trang làm bài bỏ qua cờ `shuffle` đã lưu trong đề
  (`item.shuffle`, backend vẫn lưu/trả về), chỉ đọc cài đặt trên trang `#/quiz-shuffle`.
  Nay bật xáo trộn nếu `item.shuffle === true` **hoặc** môn/bài được chọn ở trang cài đặt.

## Đã kiểm tra, không có lỗi
- Trang `#/quiz-shuffle` (chọn môn → cả môn hoặc từng bài), route và nút điều hướng.
- Hàm xáo (`shuffleParts`): chạy thử — đảo câu từng phần, đáp án phần 1, ý a,b,c,d phần 2; câu chùm liền khối; ID gốc giữ nguyên; tải lại bài dở giữ đúng thứ tự.

## Lưu ý
- Cài đặt xáo trộn của bản này lưu ở localStorage của trình duyệt (theo từng tài khoản), nên không đồng bộ giữa các thiết bị.
