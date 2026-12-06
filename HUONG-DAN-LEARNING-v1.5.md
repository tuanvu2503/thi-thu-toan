# Toán 2503 — Learning v1.5 (bản thử nghiệm)

## 1. Phạm vi và điều kiện

Bản vá cài trên v1.4.1. Giữ nguyên kho đề LaTeX, công cụ TeX Live và hệ thống PDF. Thêm `latex/learning/` (học sinh + giáo viên), liên kết từ hai trang LaTeX hiện có. GitHub Actions hiện tại đã sao chép cả thư mục `latex` nên không cần sửa workflow. Không đưa cơ sở dữ liệu thật vào GitHub.

- Đăng nhập Supabase Auth theo email/mật khẩu; hồ sơ theo UUID Auth, lớp học; RLS tách dữ liệu học sinh. Không dùng lại mật khẩu từ hệ thống cũ.
- Giáo viên đăng lý thuyết dạng văn bản/MathJax theo lớp và tuần (thứ hai–chủ nhật theo giờ Việt Nam); giao bài từ kho LaTeX đã đăng có đáp án công khai; gắn tên chuyên đề từng câu.
- Học sinh xem nội dung tuần, làm bài, nộp một lần/bài; chấm điểm tại PostgreSQL bằng cấu hình điểm của đề; xem đáp án và lời giải sau nộp; xem câu chưa đúng hoàn toàn, điểm theo thời gian, chuyên đề hay sai và gợi ý ôn tập dựa trên thống kê. Tài khoản giáo viên xem kết quả từng học sinh.
- Đề cũ có đáp án công khai trên GitHub Pages vẫn **công khai**. Bản này không phải phòng thi bảo mật; đồng hồ chỉ hỗ trợ luyện tập trên thiết bị, hạn hoàn thành chỉ mang tính nhắc nhở, không khóa nộp trễ. Không tự nộp ở máy chủ khi trình duyệt đóng; khi mở lại đề đã quá giờ thì gửi bài còn lưu trên thiết bị. Cần kết nối mạng để nộp bài. Không xóa kho đề cũ đang được giao vì tài nguyên hình ảnh vẫn dùng đường dẫn cũ.
- Chỉ nhận bài tự chấm (ABCD, Đ/S, trả lời ngắn), không có tự luận. Không tự nhập lịch sử điểm cũ. Hỗ trợ chọn tuần quá khứ và tương lai. Cùng một đề có thể giao lại thành bài tập mới; mỗi bài ghi nhận một lượt nộp. Hiện không có nút chỉnh/xóa nội dung đã giao hay đặt lại lượt nộp; quản trị viên cần xử lý thủ công trong DB khi cần.
- Thống kê chỉ có nghĩa khi giáo viên gắn chuyên đề nhất quán; không suy diễn lỗi tư duy từ đáp án. So sánh điểm quy đổi về thang 10, còn điểm gốc được lưu nguyên. Bản thử nghiệm tải theo giới hạn hàng của Supabase (thường 1.000/bảng); cần phân trang khi mở rộng. Không dùng cho sổ điểm chính thức trước khi nghiệm thu.
- Chưa tích hợp Gemini API. Điều khoản Gemini Developer API hiện hành (hiệu lực 23/03/2026) hạn chế ứng dụng có người dùng dưới 18 tuổi. Xem https://ai.google.dev/gemini-api/terms. Không gửi thông tin học sinh đến API miễn phí. Trợ lý hiện dùng quy tắc thống kê, không gọi dịch vụ AI.

## 2. Cài Supabase Learning (lần đầu)

Khuyến nghị tạo **project Supabase riêng** để không đụng dữ liệu và chính sách cũ. Mã nguồn cũ có cơ chế kiểm tra mật khẩu phía trình duyệt; không nên dùng chung mật khẩu, cần rà soát quyền truy cập bảng cũ và đổi các mật khẩu có khả năng đã bị công khai. Cổng mới không khắc phục vấn đề của trang cũ. Nếu cần cách ly mạnh hơn, triển khai cổng mới trên origin riêng sau khi rà soát.

1. Tạo project tại https://supabase.com/dashboard. Vào SQL Editor → New query, dán toàn bộ `supabase/learning/setup.sql` và Run. Script chỉ tạo bảng/hàm có tiền tố `ch1_learn_`, không sửa bảng `khao_thi_*`. Nếu báo lỗi, dừng và gửi thông báo lỗi để sửa; không tắt RLS hoặc mở quyền anon để khắc phục.
2. Trong Authentication → Users, tạo người dùng bằng email và mật khẩu mạnh riêng. Dùng email thuộc quyền quản lý hoặc email hợp lệ đã được đồng ý; dùng tài khoản thử nghiệm trước. Tắt cho phép người dùng tự đăng ký trong Authentication nếu chỉ cấp tài khoản nội bộ. Có thể tạo tài khoản giáo viên và hai tài khoản học sinh thử nghiệm. Copy UUID của từng tài khoản.
3. Trong SQL Editor chạy lệnh sau với UUID thật (thay tất cả phần giữ chỗ), không đưa mật khẩu vào SQL hay repo:

```sql
insert into public.ch1_learn_members (id, display_name, class_name, is_teacher)
values
('UUID_GIAO_VIEN', 'Giáo viên', 'GV', true),
('UUID_HOC_SINH_1', 'Học sinh thử 1', '12A1', false),
('UUID_HOC_SINH_2', 'Học sinh thử 2', '12A1', false);
```

Để thêm học sinh, tạo Auth user trước rồi chèn một dòng hồ sơ (is_teacher=false). Không cấp vai trò giáo viên cho học sinh. Có thể đổi lớp bằng SQL sau khi kiểm tra; các bài cũ theo lớp cũ có thể không còn mở lại được. Đổi mật khẩu hoặc thu hồi tài khoản qua Authentication. Không cung cấp quyền Supabase Dashboard cho học sinh.

4. Project Settings → API Keys: sao chép Project URL và khóa **publishable** (hoặc legacy anon key nếu cần), mở `latex/learning/config.js` và điền:

```js
window.CH1_LEARNING_CONFIG = {
  url: 'https://PROJECT_REF.supabase.co',
  publishableKey: 'sb_publishable_...'
};
```

Không bao giờ đưa khóa `service_role`, khóa secret, mật khẩu DB, hay API key Gemini vào đây. Project URL và publishable key được thiết kế để dùng trên trình duyệt với RLS.

5. Chép bản vá vào thư mục gốc repository, ghi đè `latex/index.html` và `latex/teacher.html`. Không xóa thư mục `latex/exams/` hay `latex/catalog.json`. Commit và Push. Mở `https://tuanvu2503.github.io/thi-thu-toan/latex/learning/` khi GitHub Pages đã cập nhật. Nếu dùng project riêng, thiết lập redirect URL cho Auth phù hợp với domain của portal (đăng nhập email/password trực tiếp không cần OAuth). Mở Ctrl+F5 khi cần.

## 3. Sử dụng

Giáo viên: đăng nhập → chọn tuần → chọn lớp → đăng lý thuyết. Để giao bài, trước tiên biên dịch, đăng đề như cũ và push GitHub (bật công khai đáp án/lời giải cho bài luyện). Đăng nhập Learning, chọn đề đã đăng, nhập hạn dự kiến, điền chuyên đề mỗi câu (ví dụ: Hàm số – Cực trị, Xác suất có điều kiện). Bấm Giao bài cho lớp. Theo dõi danh sách bài đã nộp, điểm và tiến bộ từng học sinh trong cùng trang. Lý thuyết hiện là văn bản và công thức MathJax, chưa có trình upload PDF/TikZ riêng.

Học sinh: đăng nhập vào Learning bằng tài khoản được cấp; xem lý thuyết và bài tuần. Nộp bài một lần, xem điểm và lời giải, mở sổ câu sai để ôn lại. Nếu mạng lỗi khi nộp, trang giữ trạng thái khóa và có nút Thử gửi lại. Đăng xuất khi dùng máy chung. Bài nháp nằm trong localStorage theo UID và bài; máy chung có thể lưu dữ liệu cục bộ, nên dùng thiết bị riêng hoặc xóa dữ liệu trang web sau khi nộp thành công.

## 4. Checklist nghiệm thu (cần làm trước khi dùng dữ liệu thật)

- Kiểm tra setup.sql chạy thành công trong project thử nghiệm; không tắt RLS.
- Đăng nhập giáo viên, học sinh A, học sinh B. Học sinh chỉ đọc hồ sơ của chính mình và bài/lý thuyết lớp mình. Thử tạo học sinh lớp khác để kiểm tra phân quyền lớp.
- Học sinh A nộp bài, B không thấy điểm của A. Giáo viên thấy cả hai. Dùng Auth JWT của học sinh kiểm tra REST: không được ghi trực tiếp vào `ch1_learn_attempts`, không được đọc `ch1_learn_keys`, không được thêm tài liệu/giao bài qua RPC; yêu cầu không xác thực không đọc được bảng Learning. Không dùng khóa service_role để thử quyền học sinh.
- Thử chấm đề mẫu có ABCD/ĐS/trả lời ngắn, điểm mặc định và điểm tùy chỉnh, đáp án dấu phẩy/chấm, sai/thiếu ý ĐS, nộp lại chỉ nhận kết quả cũ. Câu ngắn chỉ tối đa 4 ký tự.
- Kiểm tra câu hỏi có PNG/TikZ thật và lời giải, số câu đánh lại theo phần, đồng hồ/tải lại, gửi lỗi mạng và thử gửi lại.
- Kiểm tra điểm tối đa khác 10 hiển thị đúng và biểu đồ quy đổi đúng. Đối chiếu sổ câu sai/chuyên đề với đáp án.
- Đánh giá sự riêng tư và quyền xử lý dữ liệu học sinh, chỉ thu dữ liệu cần thiết, có phương án xóa hồ sơ khi nghỉ học.

## 5. Kiểm thử đã thực hiện

- Node kiểm tra cú pháp JavaScript, 34 kiểm thử hồi quy hệ thống PDF cũ, kiểm thử scoring/runtime LaTeX, kiểm thử model thống kê và tuần.
- Chromium: kiểm tra giao diện đăng nhập, giao bài và truyền tag chuyên đề, hồ sơ học sinh, nộp bài và khóa ô trả lời bằng API mô phỏng. Không có dữ liệu học sinh thật trong hình thử.
- Chưa thực thi SQL trên PostgreSQL/Supabase thật, chưa kiểm thử RLS, Auth và RPC trực tiếp, chưa triển khai GitHub. Cần nghiệm thu theo mục 4. Không dùng cho dữ liệu thật trước khi kiểm tra thành công.
