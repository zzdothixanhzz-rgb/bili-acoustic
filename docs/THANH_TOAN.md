# Thanh toán chuyển khoản bằng mã đơn và mã QR

## Khách thấy gì

1. Khách thêm tài liệu vào giỏ, bấm **Thanh toán**.
2. Nếu chưa đăng nhập, trang mở hộp Đăng nhập / Tạo tài khoản. Xong là đi tiếp, không phải bấm lại.
3. Trang tạo một **mã đơn** dạng `BILI12345678` và hiện **mã QR VietQR**: quét bằng app ngân hàng là điền sẵn
   ngân hàng, số tài khoản, số tiền và nội dung chuyển khoản (chính là mã đơn).
   Bên dưới có số tiền, nội dung, số tài khoản kèm nút Chép, cho khách nào muốn gõ tay.
4. Đơn chờ thanh toán nằm trong **Tài khoản của tôi**, khách mở lại mã QR hoặc huỷ đơn ở đó.
5. Khi bạn xác nhận đã nhận tiền, sản phẩm hiện trong **Sản phẩm của bạn** và khách tải được bộ tài liệu.

Giá luôn lấy từ `src/data.js` ở máy chủ, không tin số tiền trình duyệt gửi lên. Món khách đã có thì tự bỏ khỏi đơn.
Khách bấm Thanh toán lại đúng các món đó thì nhận lại đơn cũ, không ra mã mới. Mỗi khách tối đa 5 đơn chờ.

## Bạn làm gì mỗi ngày

1. App ngân hàng báo tiền về, nội dung có mã `BILI…`.
2. Mở `/quan-ly/`, phần **Đơn hàng** ở trên cùng. Tìm mã đơn, kiểm số tiền khớp.
3. Bấm **Đã nhận tiền** (ghi chú nếu cần). Khách có ngay mọi sản phẩm trong đơn, ghi là Chuyển khoản, kèm mã đơn.
   Đơn khách đã huỷ mà sau đó tiền vẫn về: vẫn bấm Đã nhận tiền được.
4. Đơn trùng hoặc khách không chuyển: bấm **Huỷ đơn**. Đơn vẫn giữ làm lịch sử.

Mọi thao tác ghi vào nhật ký của khách đó.

## Nhập tài khoản nhận tiền (chỉ bạn làm, trên Cloudflare)

Số tài khoản **không** nằm trong mã nguồn hay GitHub (repo đang công khai). Bạn tự nhập:

Cloudflare → **Workers & Pages** → **bili-acoustic** → **Settings** → **Variables and Secrets** → **Add**, loại **Text**:

| Tên biến | Ghi gì | Ví dụ |
|---|---|---|
| `PAY_BANK_BIN` | Mã BIN 6 số của ngân hàng, xem bảng dưới | `970436` |
| `PAY_BANK_NAME` | Tên ngân hàng hiện cho khách | `Vietcombank` |
| `PAY_ACCOUNT_NO` | Số tài khoản nhận tiền | |
| `PAY_ACCOUNT_NAME` | Tên chủ tài khoản, viết hoa không dấu, đúng như trên app ngân hàng | |

Bấm **Deploy** để lưu. Trang chính dùng ngay, không cần build lại.

**Bản xem trước** (preview URL của nhánh) dùng bộ biến riêng: Workers & Pages → bili-acoustic → **Previews** → nhập 4 biến trên ở đó
(hoặc `npx wrangler preview secret put PAY_ACCOUNT_NO` …). Chưa nhập thì nút Thanh toán báo "chưa cài đặt tài khoản nhận tiền" và không tạo đơn;
trang quản lý cũng nhắc.

Sau khi nhập, tự quét thử mã QR bằng app ngân hàng (không cần chuyển): app phải hiện đúng tên bạn, đúng số tiền và nội dung `BILI…`.

### Mã BIN thường dùng

Theo danh sách BIN của Ngân hàng Nhà nước (31/12/2023):

| Ngân hàng | BIN | Ngân hàng | BIN |
|---|---|---|---|
| Vietcombank | 970436 | VIB | 970441 |
| VietinBank | 970415 | SHB | 970443 |
| BIDV | 970418 | MSB | 970426 |
| Agribank | 970405 | OCB | 970448 |
| MB | 970422 | SeABank | 970440 |
| Techcombank | 970407 | KienlongBank | 970452 |
| ACB | 970416 | Eximbank | 970431 |
| VPBank | 970432 | LPBank | 970449 |
| TPBank | 970423 | Nam A Bank | 970428 |
| Sacombank | 970403 | Bac A Bank | 970409 |
| HDBank | 970437 | | |

## Kỹ thuật

- `worker/orders.js`: API đơn hàng (khách: `/api/auth/order`, `/api/auth/orders`, `/api/auth/order-cancel`;
  chủ trang: `/api/admin/orders`, `/api/admin/order-paid`, `/api/admin/order-cancel`).
- `worker/vietqr.js`: đọc 4 biến trên và tạo chuỗi VietQR (chuẩn EMVCo của NAPAS, dịch vụ `QRIBFTTA`, CRC-16/CCITT).
- `src/checkout.js`: hộp thanh toán, vẽ mã QR bằng thư viện `qrcode-generator` ngay trên trình duyệt (không gửi số tài khoản ra dịch vụ ngoài).
- Bảng `orders` trong D1 (xem `worker/schema.js`). Xác nhận đã nhận tiền chạy trong một lô D1: đổi trạng thái đơn và ghi `purchases` cùng lúc.
- Mã đơn là `BILI` + 8 chữ số. Nếu sau này nối dịch vụ báo tiền về tự động (payOS, SePay…), phần số dùng làm mã đơn của dịch vụ,
  và webhook chỉ cần gọi đúng bước "Đã nhận tiền".
