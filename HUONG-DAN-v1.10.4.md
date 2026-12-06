# Toán 2503 v1.10.4 — Giữ nhãn ý a), b), c), d) trong lời giải

Bản vá tích lũy từ v1.10, gồm các sửa lỗi v1.10.1–v1.10.3 và sửa bộ chuyển đổi LaTeX `tools/latex/converter.py`.

- Trong mỗi môi trường `itemchoice`, `\itemch` (hoặc `\item`) được chuyển thành a), b), c), d)..., bắt đầu lại từ a) ở khối mới.
- Thứ tự được giữ khi xen công thức, TikZ, ảnh hoặc immini. Danh sách itemize/enumerate thông thường giữ cách hiển thị cũ.
- Không đổi schema JSON, đáp án, điểm, hình ảnh, Supabase, Cloudflare hay Google Drive.

## Cài đặt khi sẵn sàng
1. Tắt cổng đăng đề Python nếu đang mở; sao lưu thư mục D:\thi-thu-toan.
2. Giải nén ZIP vào thư mục website, ghi đè file trùng tên. Không xóa các file cấu hình riêng.
3. Mở lại MO-CONG-DANG-DE.bat để sử dụng bộ chuyển đổi mới. Biên dịch lại một đề thử và mở xem trước.
4. Commit và Push bằng GitHub Desktop để áp dụng phần giao diện tích lũy của v1.10.3 nếu chưa cài.
5. Không chạy SQL. Không cần cài lại TeX Live hoặc kết nối Drive.

## Đề cũ
Các đề đã biên dịch trước bản vá có thể chỉ lưu dấu •, không còn dấu hiệu nhận diện itemchoice. Bản này không tự suy đoán hoặc sửa các đề đã đăng. Muốn hiển thị đúng nhãn cho các đề đó, cần biên dịch lại từ LaTeX gốc; nếu đề đã giao và có bài nộp, không xóa bài hay giao lại chỉ để sửa nhãn. Cần một quy trình cập nhật nội dung có kiểm tra để bảo toàn mã bài và lịch sử làm bài.

## Kiểm thử
36 kiểm thử Python và 7 bộ kiểm thử JavaScript đạt. Bốn lời giải đúng/sai trong de34.tex giữ nhãn a)–d) khi thử bộ chuyển đổi với hình minh họa giả lập. Kiểm thử TikZ/PNG có sẵn của dự án cũng đạt. Chưa đăng đề thử lên Supabase/Drive thật hoặc kiểm tra Safari iPhone trong bản vá này.
