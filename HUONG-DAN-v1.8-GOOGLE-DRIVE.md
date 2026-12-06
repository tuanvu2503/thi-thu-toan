# Toán 2503 v1.8 Beta — Google Drive riêng tư, ảnh chất lượng cao

Bản vá dành cho website riêng đã chạy v1.7/v1.7.1. Không chứa `latex/learning/config.js`, đề cũ, catalog cũ hay dữ liệu học sinh. Không tự động xóa hoặc di chuyển dữ liệu đang có. Nên thử với lớp/tài khoản thử nghiệm trước.

## A. Chuẩn bị (một lần)

1. Sao lưu thư mục `D:\thi-thu-toan` và dữ liệu Supabase theo hướng dẫn của Supabase. Đóng cửa sổ Python cổng đăng đề. Giải nén ZIP vào thư mục gốc website, ghi đè file trùng. **Chưa Push** cho đến khi hoàn thành các bước dưới đây.
2. Vào Supabase Dashboard, đúng project Learning hiện tại. SQL Editor → New query → dán toàn bộ `supabase/learning/upgrade-v1.8.sql` → Run. Script cần schema v1.7 đã có; không chạy lại `setup.sql` nếu hệ thống đang dùng. Chạy riêng `verify-v1.8.sql` để thử quyền/chấm điểm với dữ liệu giả và rollback. Nếu có lỗi dừng lại, không tắt RLS. Các file `reset-year...` KHÔNG chạy lúc cài đặt.
3. Mở https://console.cloud.google.com/ bằng Google cá nhân có dung lượng 5,39 TB. Tạo project mới `Toan2503`, vào APIs & Services → Library → Google Drive API → Enable.
4. Google Auth Platform: cấu hình Branding, Audience (External nếu tài khoản cá nhân), Data Access với scope `https://www.googleapis.com/auth/drive.file`. Chỉ giáo viên cần cấp quyền Google. Nếu đang Testing, thêm email giáo viên vào Test users; refresh token Testing có thể hết hạn sau 7 ngày. Khi dùng lâu dài, chọn trạng thái phù hợp với ứng dụng cá nhân theo hướng dẫn hiện hành của Google (In production hoặc Personal nếu UI cung cấp). Không cần cấp scope toàn bộ Drive cho ứng dụng tải lên.
5. Google Auth Platform → Clients → Create client → Desktop app. Tải JSON OAuth client xuống. Nhấn Windows+R, nhập `%LOCALAPPDATA%`, tạo thư mục `Toan2503` nếu chưa có, đặt JSON vào `%LOCALAPPDATA%\Toan2503\oauth-client.json`. Không để file này trong GitHub repo.
6. Chạy `CAI-GOOGLE-DRIVE.bat`, kiểm tra pip cài thành công. Chạy `KET-NOI-GOOGLE-DRIVE.bat`, đăng nhập đúng tài khoản Google và cấp quyền tạo file. Công cụ tự tạo thư mục riêng TOAN2503 (nếu thầy đã tự tạo một thư mục cùng tên thì dùng đúng thư mục do ứng dụng mới tạo, theo đường dẫn hiện trong CMD). Token và ID thư mục được lưu ở `%LOCALAPPDATA%\Toan2503`, không lưu trong mã nguồn. Không gửi token/JSON xác thực qua chat, GitHub hay email. Nếu cấp quyền hết hạn, chạy lại file kết nối.

## B. Thiết lập người đọc Drive riêng tư (một lần)

Google Drive cá nhân là chủ sở hữu và chịu dung lượng; Service Account chỉ đọc file được chia sẻ, không tải lên hoặc chiếm quyền sở hữu file.

1. Trong Google Cloud project vừa tạo, IAM & Admin → Service Accounts → Create Service Account, tên `toan2503-reader`. Không cần cấp IAM role cấp project hoặc domain-wide delegation. Sao chép email service account.
2. Trong Google Drive, mở đúng thư mục TOAN2503 vừa được phần mềm tạo. Share → nhập email service account → Viewer. General access vẫn là Restricted. Không chia sẻ "Anyone with the link". Không bật hạn chế tải xuống cho Viewer vì Worker cần đọc nội dung.
3. Service Accounts → chọn tài khoản đọc → Keys → Add key → Create new key → JSON. Nếu chính sách Google Cloud không cho tạo key thì dừng và xử lý chính sách hợp lệ hoặc dùng phương án xác thực khác; không nới quyền toàn bộ tổ chức. Giữ JSON riêng, không chép vào repo.
4. Vào https://dash.cloudflare.com/ → Workers & Pages → Create application/Worker. Tạo Worker `toan2503-drive` gói Free (nếu phù hợp). Mở Edit code, thay code mẫu bằng toàn bộ `cloudflare/worker.mjs`, Deploy. Có thể dùng Wrangler nếu đã quen.
5. Trong Worker Settings → Variables and Secrets, thêm:
   - `DRIVE_READER_JSON` loại **Secret**: toàn bộ JSON key service account vừa tạo.
   - `SUPABASE_URL`: Project URL gốc trong `latex/learning/config.js` (không có /rest/v1).
   - `SUPABASE_PUBLISHABLE_KEY`: publishable key, tuyệt đối không dùng service_role/secret key.
   - `WEB_ORIGIN`: `https://tuanvu2503.github.io` (không thêm đường dẫn `/thi-thu-toan/`).
   Deploy thay đổi. Worker không cần lưu mật khẩu giáo viên, JWT bí mật Supabase, hay quyền ghi Drive.
6. Mở file `latex/learning/drive-config.js`, điền URL Worker thật mà Cloudflare cung cấp, ví dụ `window.TOAN2503_DRIVE_WORKER = 'https://toan2503-drive.example.workers.dev';`. Chỉ URL công khai nằm trong file này. URL ví dụ không phải địa chỉ thực tế.
7. Truy cập URL Worker + `/file?kind=task&id=12345678-1234-1234-1234-123456789abc&path=questions` mà chưa đăng nhập: cần trả HTTP 401 Login required. Đây mới là kiểm tra sơ bộ; phải thử cả tài khoản thật ở mục D.

## C. Cập nhật GitHub và đăng đề

1. Kiểm tra GitHub Desktop Changes không có bất kỳ thông tin xác thực, token, key JSON hay dữ liệu cá nhân học sinh. Commit `Update Toan 2503 v1.8 Drive`, Push origin. Kiểm tra GitHub Actions báo thành công. Nhấn Ctrl+F5 trên cổng Learning.
2. Chạy lại `CAI-MO-DANG-DE-TU-WEB.bat` nếu muốn mở công cụ từ website. Từ tab Bài tập, bấm Mở công cụ đăng đề và cho phép Windows mở ứng dụng. Nếu giao thức chưa hoạt động thì chạy `MO-CONG-DANG-DE.bat` như trước. Phiên bản này mở tab localhost riêng thay cho iframe màu xám. Giữ cửa sổ Python chạy trong lúc đăng.
3. Nhập tài khoản Learning giáo viên ở đầu cổng localhost. Chọn TeX và các ảnh PNG/JPG riêng (hoặc ZIP nguồn như trước), tên đề, thời gian nếu muốn, engine. Biên dịch → xem trước → cấu hình điểm → xác nhận → Đăng đề lên Google Drive. Mật khẩu gửi HTTPS tới Supabase; access token ngắn hạn chỉ dùng khi đăng. Không Commit/Push đề.
4. Ảnh PNG/JPG trực tiếp giữ nguyên bytes; TikZ/bảng ưu tiên SVG vector; nếu không xuất được SVG thì raster fallback PNG 600 DPI. Không chạy Pillow tối ưu ảnh, không có giới hạn 3 MB/ảnh hay 9 MB/tổng ảnh của bản cũ. Giới hạn nhập nguồn + ảnh 30 MiB/lần vẫn tồn tại để tránh quá tải trình duyệt; ZIP nguồn cũng chịu giới hạn nhập. Không hứa dung lượng file vô hạn. Cổng báo kích thước thực tế.
5. Sau khi toàn bộ file được tải lên, chương trình đăng danh mục và đáp án chấm điểm gọn vào Supabase. Nếu lỗi mạng, thử lại cùng bản biên dịch; hệ thống tái sử dụng file cùng nội dung trong thư mục đề, cùng mã nhập. Nếu đóng cổng trước khi hoàn tất có thể còn file mồ côi trên Drive; không tự xóa. Không sửa file JSON/ảnh đã xuất bản trên Drive bằng tay; biên dịch lại để có phiên bản mới.
6. Quay lại tab Bài tập, làm mới kho đề, chọn đề theo tên + thời gian + mã, gắn chuyên đề và giao bài cho lớp. Hai đề cùng tên vẫn khác UUID. Sau khi đăng đề, học sinh có thể làm bài khi máy giáo viên đã tắt, miễn các dịch vụ trực tuyến đang hoạt động. Bản này đăng đề và giao bài là hai thao tác trên website, không dùng GitHub Desktop mỗi lần.
7. Đăng PDF: ở cổng localhost có mục Đăng tài liệu lý thuyết PDF. Chọn PDF (tối đa 30 MiB), tiêu đề, tên lớp chính xác và ngày thứ Hai của tuần học. Bấm đăng PDF lên Drive. Học sinh thấy tài liệu trong tab Lý thuyết của tuần được giao. Tải lại trang giáo viên để xem. Nội dung lý thuyết nhập trực tiếp dạng văn bản/MathJax vẫn lưu Supabase vì nhẹ.

## D. Nghiệm thu bắt buộc trước khi dùng học sinh thật

- SQL verify-v1.8 trả notice PASS, rollback. Script kiểm thử dùng ID tài khoản giáo viên/học sinh đã có nhưng chỉ tạo bản ghi giả.
- Giáo viên đăng đề thử có ảnh 7 MB trở lên (tổng file nhập <=30 MiB); kiểm tra Drive có `NGAN-HANG-DE/<ma-de>/...` với questions.json, review.json, hình ảnh và archive nguồn (tên file có tiền tố băm để tránh ghi đè). Folder vẫn Restricted.
- Giao cho lớp thử. Học sinh cùng lớp đăng nhập, xem đúng câu hỏi, ảnh, đồng hồ, làm và nộp bài; chấm điểm đúng. Sau khi nộp xem đúng lời giải/ảnh lời giải. Kiểm tra tài khoản khác lớp không xem được bài; cùng lớp nhưng chưa nộp không được lấy file review/ảnh riêng lời giải; không có đăng nhập không lấy được file. Tắt máy giáo viên, thử đọc đề từ thiết bị khác.
- Đăng hai đề cùng tên; thử lại khi mất mạng. Đăng PDF và kiểm tra chỉ học sinh lớp được giao tải được PDF. Kiểm tra điểm/lịch sử và thống kê chuyên đề.
- Xem Usage Supabase, Drive API quotas và Cloudflare Worker metrics. 1.000 tài khoản/năm không đồng nghĩa 1.000 học sinh thi đồng thời. Cần kiểm thử theo tải thực tế. Drive và Worker có giới hạn API, không phải CDN không giới hạn. Ảnh lớn vẫn cần Internet đủ nhanh; tải ảnh khi gần vùng hiển thị, tối đa 4 lượt đồng thời trên trang, tái dùng blob trong phiên. Worker không cache nội dung riêng tư công khai. Mỗi file cần một lượt kiểm tra quyền; theo dõi cả băng thông metadata và số lượt API.

## E. Dữ liệu và cuối năm học

- Supabase: tài khoản, lớp, danh mục, mã file Drive, cấu hình/đáp án chấm điểm, bài giao, điểm, câu đúng sai, thời gian nộp, chuyên đề. Đề mới không sao chép câu hỏi, ảnh hay lời giải vào từng bài làm. Giáo viên chỉ tải kết quả tuần đang chọn và lịch sử một học sinh khi cần, có phân trang API. Học sinh tải lịch sử riêng.
- Drive: nội dung đề đã tách câu hỏi/lời giải, hình ảnh, PDF và archive nguồn để chỉnh sửa. Tài liệu cũ trên GitHub và ngân hàng Supabase v1.7 vẫn dùng được nhưng chưa tự động di chuyển; dung lượng cũ vẫn chiếm DB. Đề cũ công khai trên GitHub không thể coi là đề bảo mật.
- Cuối năm, chỉ khi thầy muốn xóa: chạy `preview-reset-year.sql` để xem số lượng và dung lượng. Xuất bảng điểm/sao lưu riêng nếu cần lưu, xác nhận đủ dữ liệu trước khi xóa. **Không chạy reset trong năm học.** `reset-year-DANGER.sql` mặc định khóa; muốn xóa TOÀN BỘ bài làm, bài giao, lý thuyết đã giao và quyền Learning của học sinh thì đọc và sửa biến confirmation theo hướng dẫn trong file. Giáo viên, ngân hàng đề và file Drive được giữ. Mặc định không xóa tài khoản trong Supabase Auth; nếu cần xóa hẳn Auth của các học sinh Learning cũ, và project dành riêng cho Learning, xác nhận thêm biến `delete_auth_students=true`. Không áp dụng trên project dùng chung cho ứng dụng khác nếu chưa kiểm tra ảnh hưởng. Không xóa thư mục Drive. Cấp roster mới sau reset. Không có lịch xóa tự động.
- Xóa dòng PostgreSQL tạo không gian tái sử dụng; dung lượng đĩa có thể không giảm ngay. Theo dõi quota; nếu cần compact/maintenance thì thực hiện theo hướng dẫn Supabase và sao lưu trước.

## F. Kiểm thử và giới hạn bản Beta

31 kiểm thử Python (bao gồm biên dịch thực tế với PNG thử nghiệm 7.692.465 bytes, SVG bảng chứa ảnh 10.262.297 bytes giữ nguyên; upload giả lập), 5 nhóm JavaScript (runtime, điểm, danh mục, thống kê, quyền Worker với mock) đạt. Kiểm tra cú pháp JS/Python đạt. Chưa chạy SQL trên Supabase thật, chưa kết nối Drive/Cloudflare thật, chưa chạy Registry trên Windows của thầy. Môi trường Chromium hiện chặn localhost và file URL nên chưa hoàn tất kiểm thử giao diện end-to-end. Cần nghiệm thu mục D. Không có key thật trong bản vá.

Tham khảo chính thức:
- Google Drive scopes: https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- Google credentials, chia sẻ folder cho service account: https://developers.google.com/workspace/guides/create-credentials
- Drive quotas: https://developers.google.com/workspace/drive/api/guides/quotas
- Cloudflare Worker secrets: https://developers.cloudflare.com/workers/configuration/secrets/
- Supabase pricing: https://supabase.com/pricing
