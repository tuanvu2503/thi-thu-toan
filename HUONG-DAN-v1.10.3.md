# Toán 2503 v1.10.3 — Giao diện máy tính và điện thoại

Bản vá tích lũy cho v1.10 (bao gồm v1.10.1 và v1.10.2), hoặc cài đè trên v1.10.1/v1.10.2.

- Máy tính: bố cục hai cột, vùng làm bài rộng tới 1600px tính cả thanh điều hướng và lề; công thức ngắn hiển thị tự nhiên, không có thanh cuộn riêng.
- Điện thoại/màn hình hẹp: bố cục một cột; chỉ công thức vượt chiều rộng thực tế mới cuộn ngang. Công thức dài trên máy tính cũng có thể cuộn nếu thực sự thiếu chỗ.
- Đo kích thước hộp toán đã dựng thay vì dựa vào scrollWidth bị ảnh hưởng bởi nét chữ; tính lại khi đổi kích thước cửa sổ hoặc tải xong font. Không thay đổi biểu thức LaTeX hay thu nhỏ ảnh.
- Giữ nguyên màu đánh dấu đáp án, chấm điểm, đồng hồ và dữ liệu từ v1.10.2.

## Cài đặt
1. Sao lưu thư mục D:\thi-thu-toan.
2. Giải nén ZIP vào thư mục đó, chọn ghi đè các file trùng tên. Không xóa các file cấu hình đang dùng.
3. GitHub Desktop: Commit `Update v1.10.3 Responsive Math` rồi Push origin.
4. Kiểm tra GitHub Actions thành công; mở lại web, Ctrl+F5 trên máy tính; trên điện thoại tải lại trang.
5. Không cần SQL mới, không thay Supabase, Drive, Cloudflare hoặc đăng lại đề.

## Kiểm thử
Chromium với MathJax cục bộ và dữ liệu giả lập: 320, 390, 844, 980, 1280, 1920px, cả trang luyện tập và bài tập học sinh; kiểm tra công thức mẫu ngắn, công thức dài, thay đổi kích thước cửa sổ, màu đáp án và trạng thái trước/sau nộp. 7 bộ kiểm thử JavaScript hiện có đều đạt. Chưa thử Safari iPhone hay dữ liệu Supabase thật.
