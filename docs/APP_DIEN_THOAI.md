# App Bili_Acoustics trên điện thoại (Xiaomi 14 Pro)

App là trang `/quan-ly/` cài từ Chrome lên màn hình chính. Khi khách nhắn trong khung
**Cần tư vấn trực tiếp?**, điện thoại báo ngay, kể cả lúc app đang đóng. Bấm vào thông báo
là mở đúng cuộc trò chuyện. Không cần App Store / CH Play, miễn phí.

Không cần nhập khoá nào trên Cloudflare: Worker tự tạo khoá thông báo (VAPID) ở lần đầu và
cất trong CSDL D1 (bảng `push_vapid`). Mỗi điện thoại đã bật thông báo là một dòng trong
`push_subscriptions`. Mã: `worker/push.js`, `public/quan-ly/sw.js`, `public/quan-ly/manifest.webmanifest`.

Lưu ý: thông báo bật trên địa chỉ bản xem trước không dùng được cho trang chính (khác địa chỉ).
Sau khi đưa lên trang chính, cài lại app từ https://bili-acoustic.zzdothixanhzz.workers.dev/quan-ly/.

## 1. Cài app
1. Mở **Chrome** (không dùng Mi Browser), vào `<địa chỉ trang>/quan-ly/`, đăng nhập bằng tài khoản chủ trang.
2. Ở ô **App Bili_Acoustics trên điện thoại**, bấm **Cài app**. Nếu không thấy nút: menu ⋮ của Chrome → **Cài đặt ứng dụng** (hoặc **Thêm vào Màn hình chính** → **Cài đặt**).
3. Trên màn hình chính có biểu tượng **Bili_Acoustics**. Từ giờ mở bằng biểu tượng này.

## 2. Bật thông báo
1. Mở app Bili_Acoustics, đăng nhập nếu được hỏi.
2. Bấm **Bật thông báo trên máy này** → **Cho phép**.
3. Bấm **Gửi thông báo thử**: vài giây sau điện thoại phải báo.

## 3. Cài đặt HyperOS để thông báo không bị chặn
Thông báo đi qua Chrome và dịch vụ Google Play, nên cần cho Chrome chạy nền:
1. **Cài đặt → Ứng dụng → Quản lý ứng dụng → Chrome**:
   - **Tự khởi động** (Autostart): bật.
   - **Tiết kiệm pin** (Battery saver): chọn **Không hạn chế** (No restrictions).
   - **Thông báo**: bật.
2. Cũng trong **Quản lý ứng dụng**, tìm **Bili_Acoustics** → **Thông báo**: bật, cho hiện trên màn hình khoá và cho phép âm thanh / rung.
3. (Nên làm) Mở màn hình đa nhiệm, kéo thẻ Chrome xuống (hoặc nhấn giữ → biểu tượng ổ khoá) để khoá Chrome, tránh bị dọn khi tắt app nền.
4. Xiaomi 14 Pro chỉ bán ở Trung Quốc: nếu máy chạy phần mềm bản Trung Quốc, cần có và bật **Google Play services**. Thiếu nó thì nút Bật thông báo sẽ báo lỗi, khi đó chỉ còn email báo tin.

Tên mục có thể khác chút tuỳ phiên bản HyperOS và ngôn ngữ máy.

## Tắt / đổi máy
Bấm **Tắt trên máy này** trong app. Máy cũ bị gỡ app thì dòng đó tự xoá ở lần gửi sau.
App giữ đăng nhập: còn mở app trong vòng 90 ngày thì không phải đăng nhập lại. App vẫn có thể bị đăng xuất nếu xoá dữ liệu Chrome, dọn bộ nhớ Chrome trong Bảo mật / Dọn dẹp của Xiaomi, hoặc gỡ app.
