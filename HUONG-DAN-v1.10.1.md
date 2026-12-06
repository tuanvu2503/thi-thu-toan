# Toán 2503 v1.10.1 — hiển thị công thức trên điện thoại

Bản vá dành cho website đã cập nhật v1.10. Chỉ ghi đè các file trong ZIP, không cần đổi SQL, Edge Function, Cloudflare, Drive hoặc cấu hình tài khoản.

## Cập nhật
1. Sao lưu thư mục D:\thi-thu-toan rồi giải nén ZIP trực tiếp vào thư mục này, chọn ghi đè file trùng.
2. GitHub Desktop: Commit to main với Summary `Update v1.10.1 Mobile Math`, sau đó Push origin.
3. Xác nhận lượt GitHub Actions mới thành công; nếu cần, chạy workflow mới ở Deploy to GitHub Pages (nhánh main).
4. Tải lại website trên điện thoại, mở một bài có công thức dài, kiểm tra cả lúc làm bài và xem lời giải. Có thể thử tab riêng tư để tránh bộ nhớ đệm cũ. Không xóa dữ liệu trình duyệt khi đang làm bài.

## Thay đổi
- Bố cục một cột ở màn hình hẹp (tới 1000 CSS px; thiết bị trỏ thô tới 1150 px), giữ bảng tiến độ ở đầu bài. Máy tính màn hình rộng vẫn hai cột.
- Chặn công thức dài làm giãn khung, cho phép cuộn ngang riêng công thức inline và display. Đoạn văn vẫn tự ngắt dòng; MathJax 3 không tự chia một công thức dài thành nhiều dòng toán học. Không biến đổi mã LaTeX, nội dung câu hỏi, đáp án hoặc chấm điểm.
- Công thức tràn có gạch báo và dòng hướng dẫn vuốt ngang tại nội dung; có thể focus bằng bàn phím. Bảng đúng/sai, bốn ô nhập đáp án ngắn, ảnh và khối hình cạnh văn bản thích ứng màn hình.
- Giữ nguyên chất lượng PNG/SVG, không thêm thư viện hoặc yêu cầu API. Đề đã đăng tự dùng giao diện mới, không cần đăng lại.

## Kiểm thử
Đã chạy 7 bộ test JavaScript hiện có. Chromium dùng mã render thực tế của hai trang bài tập và luyện đề, dữ liệu bài làm giả lập và MathJax CHTML 3.2.1 cục bộ (website vẫn dùng 3.2.2), ở chiều rộng CSS 320, 390, 844, 980, 1280 px. Không có tràn ngang tài liệu; các công thức vượt chiều rộng có thể cuộn đến cuối. Chưa kiểm thử trên iPhone Safari/Android thực tế, CDN sản xuất hoặc dữ liệu Supabase/Drive của giáo viên.
