# Toán 2503 v1.9.1 — Xóa bài tập đã giao

Cập nhật từ v1.9. Sao lưu mã nguồn và cơ sở dữ liệu trước khi cập nhật.

1. Giải nén bản vá vào `D:\thi-thu-toan`, ghi đè các file trùng tên.
2. Trong Supabase SQL Editor chạy toàn bộ `supabase/learning/upgrade-v1.9.1.sql`. Script chỉ tạo hàm và cấp quyền, không xóa bài nào khi cài đặt.
3. Mở tab SQL mới, chạy toàn bộ `supabase/learning/verify-v1.9.1.sql` (có `begin;` và `rollback;`, yêu cầu ít nhất một giáo viên và một học sinh). Kiểm tra không có lỗi. Kiểm thử dùng đề và bài nộp giả; không truy cập Drive thật. Nếu lỗi, dừng trước khi Push.
4. GitHub Desktop: kiểm tra không có khóa bí mật, commit `Update Toan 2503 v1.9.1` và Push origin. Đợi GitHub Actions thành công, tải lại trang (Ctrl+F5).
5. Giáo viên vào Bài tập → Bài tập đã giao trong tuần → Xóa cạnh bài cần xóa. Xác nhận rõ tên/lớp/tuần. Thử trên một bài giao thử trước, có một bài nộp thử để đối chiếu điểm. Không có khôi phục tự động.

Xóa theo UUID của lần giao, không theo tên đề. Hàm chỉ cho giáo viên gọi, khóa bản ghi bài giao, xóa bài nộp và bài giao trong cùng giao dịch. Bản đáp án của lần giao được xóa theo FK cascade có sẵn. Ngân hàng đề, file Drive, các lần giao khác, tài khoản, học phí, điểm danh và lý thuyết không bị xóa. Không thay đổi Edge Function student-admin, config.js, drive-config.js, Cloudflare hay TeX Live.

Trang giáo viên làm mới sau khi xóa. Trang học sinh làm mới khi tải lại hoặc khi quay lại tab/cửa sổ (focus). Không phải đồng bộ thời gian thực; trang bài thi đã mở có thể còn hiển thị nội dung đã tải, nhưng máy chủ từ chối nộp lại sau khi xóa. Bài nộp đã xóa không còn được đưa vào thống kê điểm, chuyên đề và sổ tay câu sai khi tải dữ liệu mới.

Kiểm thử Node: test_delete_task.mjs, test_model.js, test_v181.mjs, test_drive_worker.mjs đạt. Chưa chạy SQL trên Supabase thật; kiểm thử trình duyệt toàn trang bị môi trường chặn/timeout. Kiểm tra thực tế trước khi xóa bài thật.
