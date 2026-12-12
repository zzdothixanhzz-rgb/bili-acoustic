# Tài khoản khách — hướng dẫn cho chủ trang

Khách tạo tài khoản và đăng nhập ở nút **Đăng nhập** trên trang. Tài khoản khách chỉ để đăng nhập,
không sửa được nội dung trang. Dữ liệu nằm trong CSDL D1 `bili-acoustic-users` trong tài khoản
Cloudflare của chủ trang (bản xem trước và trang chính dùng chung CSDL này).

## Xem được mật khẩu của khách không?
Không. Trang chỉ lưu bản băm (PBKDF2-SHA256), không lưu mật khẩu gốc, nên không ai đọc lại được,
kể cả chủ trang.

## Khách quên mật khẩu thì làm sao?
Hiện tài khoản khách chỉ có họ tên, email và ngày tạo, nên cách đơn giản nhất là **xoá tài khoản cũ
rồi để khách tạo lại bằng đúng email đó**:

1. Vào trang quản lý Cloudflare → **Storage & Databases** → **D1 SQL Database** → `bili-acoustic-users` → **Console**.
2. Dán hai dòng sau, thay `email-cua-khach@vi-du.com` bằng email của khách (giữ dấu nháy đơn), rồi bấm **Execute**:

```sql
DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = 'email-cua-khach@vi-du.com');
DELETE FROM users WHERE email = 'email-cua-khach@vi-du.com';
```

3. Báo khách vào trang, bấm **Đăng nhập** → **Tạo tài khoản** với cùng email và mật khẩu mới.

Email phải viết chữ thường, vì trang lưu email ở dạng chữ thường.
Xem danh sách tài khoản: `SELECT id, email, name, datetime(created_at/1000, 'unixepoch') AS tao_luc FROM users ORDER BY id DESC;`

## Về sau
Khi tài khoản khách gắn với đơn hàng hay tài liệu đã mua, xoá tài khoản sẽ mất dữ liệu đó. Lúc ấy nên
làm chức năng **Quên mật khẩu** gửi link đặt lại qua email. Việc này cần tên miền riêng đã xác minh
trong Resend (xem `docs/FORM_LIEN_HE.md`), vì chưa có tên miền thì Resend chỉ gửi được tới email chủ tài khoản.
