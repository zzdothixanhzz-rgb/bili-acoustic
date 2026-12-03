# Form Liên hệ / Đặt lịch khảo sát — hướng dẫn cài đặt cho chủ dự án

Form nằm ở mục **Đặt lịch khảo sát / Liên hệ** (`#dat-lich`) trên trang chủ. Khi khách bấm "Gửi yêu cầu":

1. Trình duyệt gửi dữ liệu tới `POST /api/contact` (Worker trong `worker/index.js`).
2. Worker kiểm tra dữ liệu, kiểm tra **Cloudflare Turnstile** (chống spam).
3. Worker gửi email qua **Resend** tới địa chỉ trong `CONTACT_TO_EMAIL`. Email có nút Trả lời gửi thẳng cho khách (nếu khách để lại email).

Bạn cần làm 4 bước dưới đây **một lần**. Chưa làm xong thì form hiện ghi chú "Form chưa được cấu hình" kèm email và số điện thoại, phần còn lại của website vẫn chạy bình thường.

> Không dán API key hay secret key vào chat, vào mã nguồn hay vào file nào trong repo. Chỉ nhập trong Cloudflare Dashboard.

---

## (a) Tạo tài khoản Resend và API key

1. Mở https://resend.com → **Sign up**. Đăng ký **bằng chính email bạn muốn nhận thư từ form** (ví dụ email bạn đang dùng ở cuối trang).
   Lý do: khi chưa xác minh tên miền riêng, Resend **chỉ cho gửi tới đúng email chủ tài khoản**.
2. Xác nhận email theo thư Resend gửi tới.
3. Trong Resend: **API Keys** → **Create API Key**.
   - Name: `bili-acoustic-form`
   - Permission: **Sending access**
   - Domain: **All domains** (hoặc để mặc định)
4. Bấm **Add**, chép key (dạng `re_...`). Key chỉ hiện **một lần**. Tạm lưu ở chỗ an toàn (trình quản lý mật khẩu), lát nữa dán vào Cloudflare.

**Giới hạn gói Free của Resend:** 100 email/ngày, 3.000 email/tháng. Đủ cho form liên hệ. Không cần nhập thẻ.

**Người gửi:** email đến từ `Bili Acoustic <onboarding@resend.dev>`. Khi nào có tên miền riêng (ví dụ `biliacoustic.vn`), xác minh tên miền trong Resend → Domains rồi báo Claude đổi địa chỉ người gửi. Khi đó gửi được tới bất kỳ email nào.

---

## (b) Tạo widget Cloudflare Turnstile

1. Đăng nhập https://dash.cloudflare.com → menu trái chọn **Turnstile** (miễn phí).
2. Bấm **Add widget**.
   - **Widget name:** `Bili Acoustic – form liên hệ`
   - **Hostname management → Add hostnames:** `bili-acoustic.zzdothixanhzz.workers.dev`
     Muốn thử form trên **preview URL** của nhánh (dạng `<ten-nhanh>-bili-acoustic.zzdothixanhzz.workers.dev`) thì thêm đúng hostname preview đó. Khi gắn tên miền riêng thì thêm tên miền đó.
   - **Widget mode:** **Managed**
   - Pre-clearance: **No**
3. Bấm **Create**. Màn hình hiện:
   - **Site Key** (công khai, sẽ hiển thị trên trang) → dùng cho `TURNSTILE_SITE_KEY`
   - **Secret Key** (bí mật) → dùng cho `TURNSTILE_SECRET_KEY`

---

## (c) Nhập 4 secret vào Cloudflare Worker

Cloudflare → **Workers & Pages** → **bili-acoustic** → **Settings** → **Variables and Secrets** → **Add**.
Với mỗi dòng dưới đây: **Type = Secret**, nhập tên đúng chữ hoa/thường, dán giá trị, bấm **Deploy** (hoặc **Save**).

| Tên | Giá trị |
|---|---|
| `RESEND_API_KEY` | API key Resend ở bước (a), dạng `re_...` |
| `CONTACT_TO_EMAIL` | Email nhận thư. **Phải trùng email đăng ký Resend** |
| `TURNSTILE_SITE_KEY` | Site Key ở bước (b) |
| `TURNSTILE_SECRET_KEY` | Secret Key ở bước (b) |

Ghi chú:
- `TURNSTILE_SITE_KEY` không phải bí mật, nhưng để chung loại Secret cho gọn. Trang tự lấy giá trị này qua `/api/contact/config`, không cần build lại.
- `wrangler.jsonc` có `"keep_vars": true`, nên các lần deploy sau **không xoá** secret bạn đã nhập.
- Nhập secret xong, Cloudflare áp dụng ngay cho bản đang chạy. Không cần push code.
- **Preview URL của nhánh** (Workers Builds chạy `npx wrangler preview`) dùng **bộ secret riêng**, không lấy secret của production. Muốn thử gửi form trên preview: Workers & Pages → bili-acoustic → **Previews** → nhập 4 secret ở đó (hoặc `npx wrangler preview secret put <TÊN>`), và thêm hostname preview vào widget Turnstile. Không làm thì form trên preview chỉ hiện ghi chú "Form chưa được cấu hình", phần còn lại của trang vẫn xem được bình thường.

---

## (d) Gửi thử sau khi deploy

1. Mở https://bili-acoustic.zzdothixanhzz.workers.dev/#dat-lich (nhớ tải lại trang bằng Ctrl+F5).
2. Ô xác minh Cloudflare phải hiện phía trên nút "Gửi yêu cầu" (thường tự tích xanh).
3. Điền họ tên, số điện thoại hoặc email, nội dung → **Gửi yêu cầu**.
4. Thấy dòng xanh "Đã gửi yêu cầu…" → kiểm tra hộp thư `CONTACT_TO_EMAIL` (cả mục Spam/Quảng cáo). Tiêu đề dạng `[Bili Acoustic] Khảo sát trạm đo – Tên khách`.
5. Trong Resend → **Emails** (hoặc **Logs**) có thể xem từng thư đã gửi.

| Thông báo trên form | Cách xử lý |
|---|---|
| "Form chưa được cấu hình…" | Thiếu `TURNSTILE_SITE_KEY`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY` hoặc `CONTACT_TO_EMAIL`. Kiểm tra lại tên ở bước (c) |
| "Không xác minh được bạn không phải robot…" | Site key và secret key không cùng một widget, hoặc hostname chưa được thêm ở bước (b) |
| "Chưa gửi được yêu cầu do lỗi hệ thống…" | Resend từ chối: sai API key, hoặc `CONTACT_TO_EMAIL` khác email đăng ký Resend, hoặc đã hết 100 email/ngày. Xem Resend → Logs |
| Ô xác minh không hiện | Hostname chưa có trong widget Turnstile, hoặc trình duyệt chặn `challenges.cloudflare.com` |

---

## Dành cho người phát triển: chạy thử trên máy

```bash
cp .dev.vars.example .dev.vars   # dùng test key công khai của Turnstile
npm run build
npx wrangler dev                 # http://localhost:8787
```

- Test key Turnstile luôn xác minh thành công, widget hiện chữ "Chỉ để kiểm tra".
- Để trống `RESEND_API_KEY` thì form trả 503 "Form chưa được cấu hình". Điền key thật và `CONTACT_TO_EMAIL` vào `.dev.vars` nếu muốn gửi email thật từ máy.
- `.dev.vars` đã có trong `.gitignore`. Không commit file này.
