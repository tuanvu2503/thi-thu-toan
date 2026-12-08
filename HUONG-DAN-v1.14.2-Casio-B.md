# Math Studio v1.14.2 — chuẩn bị tích hợp máy tính phương án B

Bản vá dành cho website đã cập nhật v1.14.1. **Chưa kích hoạt máy tính B** vì chưa xác minh được URL đang chạy và quyền sử dụng ROM. Bản này không chứa mã, ROM hay WebAssembly của bên thứ ba.

Nguồn tham khảo: https://github.com/vinhtran82ai/casio . Repository công bố AGPL-3.0 nhưng README ghi chỉ dùng học tập, không dùng thương mại; quyền đối với ROM cần làm rõ riêng. index.html có tiêu đề Casio 580 VNX Emulator, nhưng chưa chạy kiểm thử được. Không coi URL GitHub repository là trang máy tính. Chưa xác nhận được GitHub Pages của repository đang hoạt động.

## Cách kích hoạt khi có quyền sử dụng và đường dẫn thật

1. Xác nhận với tác giả và bên có quyền đối với ROM về phạm vi sử dụng (bao gồm website dạy học thu phí nếu áp dụng).
2. Có địa chỉ HTTPS chạy thật của emulator trên origin riêng, cho phép iframe; kiểm tra trên iPad và máy tính. Không đặt mã bên thứ ba trên cùng origin với Math Studio, kể cả ở repository GitHub Pages khác nhưng cùng tên miền.
3. Sao lưu website, giải nén ghi đè vào D:\thi-thu-toan. Mở `latex/learning/calculator-config.js`. Đổi `enabled:false` thành `enabled:true`, điền URL đã xác minh vào `url:''`. Không nhập URL GitHub repository hay URL raw.
4. Commit và Push GitHub Desktop. Không cần SQL, Edge Function, Cloudflare Worker hay công cụ đăng đề. Mở một bài thử bằng tài khoản học sinh, nhấn Casio. Kiểm tra SHIFT, ALPHA, MENU, phân số, SOLVE, tích phân, TABLE; so sánh với máy thật.
5. Khi B không hoạt động, nút Dùng bản cũ chuyển về Tikz-Physics. Nút Thử bản B chuyển lại. Đổi nguồn sẽ khởi động lại máy tính (mất phép tính đang thực hiện); ẩn/mở lại cửa sổ không đổi nguồn. Không có cơ chế tự xác nhận iframe tải thành công do giới hạn khác origin.
6. Muốn trở lại bản cũ cho toàn trường: đổi `enabled:false`, Commit/Push, tăng phiên bản cache của `calculator-config.js` trong `exam.html` khi cập nhật cấu hình nếu cần.

## Phạm vi và kiểm thử

- Giữ nguyên code giấy nháp v1.14.1, bao gồm xóa trang không xác nhận và hoàn tác. Không đổi khóa lưu nháp.
- Chỉ đổi cấu hình máy tính, lựa chọn nguồn và phiên bản cache của script. Không đụng tới cơ sở dữ liệu, đề, bài nộp, điểm số, thời hạn hoặc đáp án.
- Iframe tải theo yêu cầu, giữ sandbox, no-referrer và giới hạn quyền thiết bị. Cấu hình chỉ chấp nhận HTTPS khác origin, không chứa tên đăng nhập/mật khẩu. Không truyền thông tin học sinh vào iframe.
- Đã thử bằng Node và DOM giả lập; URL phương án B trong kiểm thử chỉ là URL mô phỏng. Chưa kiểm thử emulator B thực tế, giấy phép ROM, khả năng iframe, Safari/iPad hoặc độ chính xác của máy tính.
- Bản vá tùy chọn; chưa cần cài nếu chưa có URL và quyền sử dụng B. Cấu hình mặc định giữ nguyên máy tính đang sử dụng.
