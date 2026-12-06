# Toán 2503 v1.10.2 — Xem đáp án theo kết quả + tối ưu điện thoại

Bản vá cộng dồn cho v1.10, đã gồm toàn bộ thay đổi v1.10.1. Không cần cài v1.10.1 trước.

## Sau khi nộp bài
- Câu đúng hoàn toàn: khung viền xanh lá, lời giải nền xanh nhạt.
- Câu sai hoặc đúng chưa đủ ý: khung viền đỏ, lời giải nền đỏ nhạt. Chữ công thức vẫn màu tối để dễ đọc.
- Trắc nghiệm: phương án đúng xanh; phương án đã chọn sai đỏ; phương án không chọn và không đúng giữ màu trung tính.
- Đúng/Sai: từng ô được đánh dấu theo đáp án chuẩn, không dựa trên chữ Đúng hay Sai. Một câu đúng 3/4 ý vẫn có khung đỏ, giữ nguyên điểm được chấm.
- Trả lời ngắn: đáp án đã nhập đúng xanh, sai đỏ; đáp án chuẩn màu xanh. Câu bỏ trống hiện Chưa trả lời.
- Bảng tiến độ sau nộp bài: xanh cho câu đúng, đỏ cho câu chưa đúng, xám cho câu chưa chấm.
- Trước khi nộp bài không hiển thị màu chấm hay đáp án. Với bài giao từ Drive, nếu chưa tải được lời giải, chỉ hiển thị trạng thái đã chấm từ Supabase; không suy đoán đáp án chuẩn.
- Giữ nguyên cách tính điểm, dữ liệu, đồng hồ và chất lượng ảnh. Công thức dài cuộn ngang riêng; màn hình nhỏ chuyển bố cục một cột.

## Cài đặt
1. Sao lưu thư mục D:\thi-thu-toan.
2. Giải nén ZIP trực tiếp vào thư mục đó, ghi đè các file trùng tên. Không tạo thư mục lồng.
3. GitHub Desktop: chọn repository thi-thu-toan, nhánh main; kiểm tra Changes không chứa khóa bí mật, mật khẩu hay dữ liệu học sinh.
4. Commit: Update v1.10.2 Review Colors and Mobile. Push origin.
5. Khi GitHub Actions thành công, tải lại website (Ctrl+F5 trên PC). Thử mở một bài đã nộp trên điện thoại.

Không cần SQL, Edge Function, Supabase, Cloudflare, Drive, TeX Live hay đăng lại đề.

## Kiểm thử
Đã chạy 7 bộ kiểm thử JS hiện có. Chromium + MathJax thật với dữ liệu mô phỏng ở chiều rộng 320, 390, 844, 980, 1280 px cho cả trang bài tập học sinh và trang luyện đề: đúng/sai, đúng từng ý, trả lời ngắn, màu nền, điều hướng, không lộ màu trước khi nộp, thiếu đáp án Drive và không tràn trang. Chưa kiểm thử Safari iPhone hoặc Supabase thật của giáo viên.
