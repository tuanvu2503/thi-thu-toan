# Math Studio v1.12 – Kho đề và bài tập về nhà

Bản cập nhật dành cho website đã cài v1.11. Không chứa cấu hình, khóa bí mật, tài khoản hoặc tệp đề thật.

## Trước khi cập nhật
- Sao lưu thư mục D:\thi-thu-toan và cơ sở dữ liệu Supabase. Giữ nguyên config.js, drive-config.js, OAuth/token trong thư mục riêng ngoài GitHub.
- Tạm ngừng đăng đề và giao bài trong lúc nâng cấp. Thoát cửa sổ Python cổng đăng đề cũ.
- Giải nén ghi đè các tệp trong ZIP vào thư mục gốc D:\thi-thu-toan.
- Nếu chưa chạy SQL v1.11, cần chạy `supabase/learning/upgrade-v1.11.sql` và `verify-v1.11.sql` trước. Nếu đang dùng v1.11 không chạy lại các migration cũ.

## SQL bắt buộc
1. Mở Supabase SQL Editor, New query. Dán nội dung `supabase/learning/upgrade-v1.12.sql` rồi Run. Nếu báo lỗi, dừng; không Push.
2. Query mới: dán `supabase/learning/verify-v1.12.sql` rồi Run. Kiểm tra dòng PASS. File verify tạo dữ liệu tạm và rollback, cần ít nhất một tài khoản giáo viên và một học sinh. Kiểm tra thêm trên tài khoản thử trước khi dùng thật.
3. GitHub Desktop: Commit `Update v1.12 Exam Bank and Homework` → Push origin. Kiểm tra Actions có dấu tích xanh; Ctrl+F5. Mở lại cổng đăng đề Windows bằng MO-CONG-DANG-DE.bat hoặc nút đã cài.

**Không chạy reset-year-DANGER.sql. Không chạy lại upgrade-v1.8.sql sau v1.12 vì nó sẽ thay hàm phân quyền/chấm điểm mới.** Không cần sửa Cloudflare Worker; resolver SQL được nâng cấp. Không cần thay Edge Function student-admin.

## Dùng tính năng mới
- Lớp học → Điểm danh: chọn buổi → Sửa ngày buổi đã chọn / Sửa giờ → Lưu ngày/giờ. Với buổi đã lưu, di chuyển điểm danh theo buổi và tính lại khoản phải thu của tháng cũ/tháng mới nếu có đơn giá. Không tự chuyển khoản đã thu giữa hai tháng. Không cho ghi đè buổi trùng ngày/giờ hoặc điểm danh cũ.
- Hồ sơ học sinh → bấm tên → Lịch sử bài làm → bấm bài. Mở nguyên bài học sinh đã nộp (chỉ đọc), gồm câu hỏi, lựa chọn, đáp án và lời giải nếu có. Giáo viên xem được dù chưa công bố cho học sinh.
- Kho đề: đăng TeX và ảnh như cũ, không đặt giờ tại cổng đăng. Xem đề, đáp án và lời giải. Xóa khỏi kho là lưu trữ mềm: không xóa vật lý Drive, điểm hoặc bài đã giao. Đề đã giao không bị mất. Đề GitHub công khai cũ vẫn có thể giao nhưng không thể giấu đáp án đã công khai; không sửa trực tiếp bằng kho Drive.
- Sửa từng câu: cổng Windows phải đang chạy, mở từ tài khoản giáo viên. Sửa khối văn bản LaTeX, lựa chọn, đáp án, thêm lời giải; giữ nguyên ảnh và cấu trúc câu. Lưu tạo phiên bản mới và ẩn phiên bản cũ khỏi kho. Bài đã giao dùng phiên bản cũ; không tự chấm lại điểm. Muốn thay ảnh hay thay cấu trúc câu, dùng Thay bằng file TeX mới (kèm ảnh gốc nếu cần).
- Bổ sung lời giải từ TeX: chọn đúng đề gốc trong Kho đề rồi bấm Bổ sung lời giải từ TeX. Chọn tệp đầy đủ đã bổ sung, kèm ảnh theo nhu cầu. Công cụ so khớp câu hỏi, thứ tự, đáp án, thang điểm và tham chiếu ảnh; nếu không khớp, từ chối. Không được làm mất lời giải cũ. Chỉ đổi tệp review trên Drive, giữ mã đề, câu hỏi và điểm đã lưu. Nếu hình TikZ được biên dịch ra tham chiếu khác, thao tác sẽ từ chối thay vì ghi đè nhầm. Thử với một đề trước.
- Bài tập về nhà: chọn đề, lớp, tuần, tên và hạn; chọn Có đếm thời gian (1–300 phút) hoặc không; ô Hiện đáp án chi tiết mặc định tắt đối với đề kho riêng. Bộ đếm giờ chạy trên trình duyệt như trước, không phải cơ chế thi bảo mật. Bấm Giao bài cho lớp.
- Trong Bài tập về nhà đã giao trong tuần: mở từng bài → tích hoặc bỏ tích Hiện đáp án chi tiết. Học sinh tải lại bài làm sẽ nhận quyền mới. Khi tắt, chỉ trả về điểm, không trả chi tiết bài nộp/đáp án qua các API hiện tại. Khi bật, học sinh đã nộp mới xem lời giải; giáo viên luôn xem được. Không thể thu hồi nội dung học sinh đã đọc/chụp trước đó. Bài cũ mặc định giữ quyền xem như trước.

## Gemini (tùy chọn, có thể cấu hình sau khi kiểm tra website)
- Tạo Edge Function mới tên `classify-topics` trên Supabase. Dán toàn bộ `supabase/functions/classify-topics/index.ts` rồi Deploy.
- Trong Settings của function này: Verify JWT with legacy secret = OFF, lưu. Function xác thực quyền giáo viên qua RPC Supabase; không mở quyền cho học sinh.
- Edge Functions → Secrets: thêm `GEMINI_API_KEY` (khóa API của thầy, không chia sẻ, không ghi vào GitHub) và `GEMINI_MODEL` (tên model Gemini đang được cấp quyền gọi generateContent, ví dụ chọn model Flash có sẵn trong tài khoản AI Studio; không gồm `models/`). Kiểm tra hạn mức và chi phí của API trước khi sử dụng. Google AI Pro không tự động đảm bảo API miễn phí.
- Kho đề → chọn đề → sửa danh mục SGK (mặc định là gợi ý chuyên đề Toán 10–12, chưa cố định một bộ sách) → AI gợi ý phân loại → kiểm tra từng nhãn → Lưu phân loại. Gửi từng nhóm tối đa 10 câu, chỉ văn bản đề/lựa chọn và danh mục, không gửi tên học sinh, điểm, đáp án cá nhân. Ảnh chỉ được biểu diễn bằng nhãn [Hình], AI có thể chưa phân loại được câu cần đọc hình. Phân loại lưu theo đề; bài mới nhận nhãn này. Không tự gắn lại nhãn bài đã nộp. Thống kê nâng cao theo SGK sẽ làm ở giai đoạn sau.

## Kiểm thử và giới hạn
- 39 kiểm thử Python và 7 bộ JavaScript đã chạy đạt. Kiểm tra giao diện Chromium bằng dữ liệu mô phỏng: đổi ngày, xem kho đề, gợi ý AI giả lập, tùy chọn giờ, xem điểm riêng, giáo viên xem đầy đủ bài, học sinh xem khi mở đáp án. TypeScript kiểm tra kiểu với shim Deno.
- Chưa chạy migration/verify trên PostgreSQL Supabase thật, chưa gọi Gemini bằng khóa của thầy, chưa tải đề thật lên Drive hoặc thử công cụ Windows thật. Kiểm thử với tài khoản giả trước khi dùng chính thức. Khi mở bài cũ vẫn phải tải lại để thấy thay đổi. Bản mới không thay đổi độ phân giải hình ảnh.
