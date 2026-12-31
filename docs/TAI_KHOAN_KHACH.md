# Tài khoản khách — hướng dẫn cho chủ trang

Khách tạo tài khoản và đăng nhập ở nút **Đăng nhập** trên trang. Tài khoản khách chỉ để đăng nhập và
xem sản phẩm mình đã mua, không sửa được nội dung trang. Dữ liệu nằm trong CSDL D1 `bili-acoustic-users`
trong tài khoản Cloudflare của chủ trang (bản xem trước và trang chính dùng chung CSDL này).

## Trang quản lý khách: `/quan-ly/`
Ở đây chủ trang xem danh sách khách, xem mỗi khách đã mua gì, cấp hoặc cấp lại sản phẩm, thu hồi, và
tạo link đặt lại mật khẩu khi khách quên.

### Bật quyền chủ trang (làm một lần)
1. Trên trang, bấm **Đăng nhập** → **Tạo tài khoản** cho chính bạn (nếu chưa có).
2. Vào Cloudflare → **Storage & Databases** → **D1 SQL Database** → `bili-acoustic-users` → **Console**.
3. Dán dòng sau, thay bằng email tài khoản của bạn (viết chữ thường, giữ dấu nháy đơn), rồi bấm **Execute**:

```sql
INSERT INTO site_owners (email) VALUES ('email-cua-ban@vi-du.com');
```

Bảng `site_owners` được tạo tự động ở lần đầu có người mở trang. Nếu Console báo không có bảng này,
hãy mở trang chủ một lần rồi chạy lại.

Không có nút hay API nào trên trang ghi vào `site_owners`, nên khách không thể tự cho mình quyền này.
Người không có tên trong bảng mở `/quan-ly/` chỉ thấy ô đăng nhập; mọi đường dẫn `/api/admin/*` trả
"Không tìm thấy". Phiên đăng nhập tự gia hạn: còn mở trang hay app trong vòng 90 ngày thì không bị đăng xuất. Mất máy thì dùng link đặt lại mật khẩu cho chính tài khoản mình để đăng xuất mọi máy.
Mật khẩu tài khoản chủ trang là chìa khoá duy nhất, nên đặt mật khẩu dài và không dùng lại ở nơi khác.

Gỡ quyền: `DELETE FROM site_owners WHERE email = 'email-cua-ban@vi-du.com';`

### Ghi nhận khách đã mua
Khi nhận được tiền (chuyển khoản, tiền mặt…), mở `/quan-ly/`, tìm khách theo email, chọn sản phẩm,
chọn cách khách có sản phẩm, số tiền, ghi chú (ví dụ mã chuyển khoản), rồi bấm **Cấp cho khách**.
Khách thấy sản phẩm trong **Tài khoản của tôi** → **Sản phẩm của bạn**.

- **Thu hồi** (ví dụ khi hoàn tiền): dòng vẫn được giữ làm lịch sử, khách không còn thấy sản phẩm đó.
- **Cấp lại**: bấm ở dòng đã thu hồi, hoặc cấp lại cho tài khoản mới nếu khách mất email cũ.
- Mọi thao tác ghi vào nhật ký của từng khách (ai làm, lúc nào).

## Bộ tài liệu tải về (file .zip cho khách đã mua)
File .zip của từng tài liệu nằm trong kho riêng R2 `bili-acoustic-files` trên Cloudflare của chủ trang
(bản xem trước và trang chính dùng chung kho này). Kho **không** bật truy cập công khai.

- Khách đang có sản phẩm thấy nút **Tải .zip** dưới cuốn sách trên kệ trong **Tài khoản của tôi** → **Sản phẩm của bạn**.
- Mỗi lần bấm tải, máy chủ kiểm khách đã đăng nhập và đang có sản phẩm đó. Người chưa mua, chưa đăng
  nhập, hay khách đã bị thu hồi mở link tải đều bị từ chối. Không có link cố định nào để chia sẻ.
- Khách đang có sản phẩm cũng đọc trọn được ngay trên web, xem mục dưới.
- Chủ trang tải file lên ở cuối trang `/quan-ly/`, mục **Bộ tài liệu tải về**: bấm **Tải lên** (hoặc
  **Thay file**) ở dòng sản phẩm, chọn file .zip. Tối đa 95 MB mỗi file. Tải file mới thì thay file cũ.
- Sản phẩm chưa có file thì khách không thấy nút tải.

### Đọc trọn tài liệu trên web (nút **Đọc**)
Trên kệ **Sản phẩm của bạn**, tài liệu có file PDF trong bộ .zip hiện thêm nút **Đọc**. Khách bấm vào là
đọc đủ mọi trang ngay trên trang, phóng to thu nhỏ được, không phải tải về. Người chưa mua vẫn chỉ xem
3 trang đọc thử.

- Trang lấy thẳng file PDF nằm trong bộ .zip bạn đã tải lên. **Không phải tải thêm file nào**; thay file
  .zip thì khách đọc bản mới ngay lần mở sau.
- Bộ .zip có nhiều PDF: file nằm ngoài cùng và lớn nhất mở trước, khách chọn file khác ở đầu khung đọc.
- Không thấy nút Đọc ở một tài liệu nghĩa là bộ .zip đó không có PDF, PDF bị đặt mật khẩu nén, hoặc PDF
  nằm trong một file .zip khác. Nén lại cho PDF nằm thẳng trong bộ .zip rồi bấm **Thay file**.
- Khoá học không có nút Đọc, chỉ có nút tải.
- Mỗi lần mở, máy chủ kiểm đăng nhập và quyền như khi tải. **Thu hồi** xong thì khách không mở được nữa;
  ai đang mở sẵn vẫn đọc tiếp được tới khi đóng khung đọc.
- Trang nào đã hiện trên màn hình thì khách vẫn chụp hoặc lưu lại được, và khách đã mua vốn tải được
  bộ .zip. Nút Đọc là để tiện đọc, không phải để chống sao chép.

### Tạo kho R2 (làm một lần)
1. Cloudflare → **Storage & databases** → **R2** → **Overview**. Nếu R2 chưa bật, làm theo bước đăng ký
   gói R2 (miễn phí trong mức dùng hằng tháng, Cloudflare có thể yêu cầu thêm thẻ).
2. **Create bucket**, tên đúng `bili-acoustic-files`, các mục khác để mặc định. Không bật Public access.

Tên kho khai trong `wrangler.jsonc` (binding `FILES`). Thiếu kho này thì Cloudflare không deploy được.

## Trò chuyện trực tiếp với khách

Khách bấm nút tròn góc phải trang chính (**Cần tư vấn trực tiếp?**), nhập tên, số điện thoại
hoặc email (tuỳ chọn) và tin nhắn. Khách vãng lai cũng nhắn được, không cần tài khoản; khách đã
đăng nhập thì tên và email tự điền, và mở trên máy khác vẫn thấy cuộc trò chuyện.

Bạn trả lời ở mục **Tin nhắn trò chuyện** đầu trang `/quan-ly/`:
- Cuộc có tin chưa đọc có chấm đỏ kèm số; tiêu đề thẻ trình duyệt hiện số tin chưa đọc.
- Enter để gửi, Shift + Enter để xuống dòng. Khách thấy trả lời sau vài giây nếu đang mở trang.
- Khi trang quản lý đang mở (2 phút gần nhất), khách thấy chấm xanh "đang trực tuyến".
- **Đóng cuộc trò chuyện** chỉ cất nó sang thẻ **Đã đóng**; khách nhắn tiếp thì tự mở lại.
  Không có nút xoá.
- Khi khách mở cuộc mới, hoặc nhắn lại sau 15 phút im lặng, trang gửi một email báo về địa chỉ
  nhận form liên hệ (`CONTACT_TO_EMAIL`, qua Resend). Bản xem trước không có secret nên không gửi email.

Chống spam: mỗi mạng mở tối đa 6 cuộc mỗi giờ, 60 tin mỗi 10 phút; mỗi cuộc 25 tin mỗi 5 phút.
Tin dài tối đa 1.000 ký tự. Dữ liệu ở bảng `chat_conversations`, `chat_messages` trong cùng CSDL D1.

### Gửi ảnh và tệp trong trò chuyện

Khách bấm nút kẹp giấy cạnh ô nhập (hoặc dán ảnh, kéo thả tệp vào khung) sau khi đã gửi tin
đầu tiên. Bạn bấm **Gửi ảnh / tệp** dưới ô trả lời ở `/quan-ly/` (hoặc dán ảnh, kéo thả vào khung tin).
- Ảnh (JPG, PNG, WEBP, GIF) hiện ngay trong khung; bấm vào để xem to hoặc tải về.
- Tệp khác hiện thành nút tải về: HEIC, PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, RAR, 7Z,
  âm thanh WAV, MP3, M4A, FLAC, video MP4, MOV. Không nhận HTML, SVG, file chạy được.
- Tối đa 90 MB mỗi tệp (Cloudflare gói miễn phí nhận tối đa 100 MB mỗi lần gửi). Khách gửi tối đa 20 tệp mỗi giờ cho một cuộc trò chuyện, 40 tệp mỗi giờ
  cho một mạng. Chủ trang không bị giới hạn số tệp.
- File cất trong kho riêng R2 `bili-acoustic-files`, thư mục `chat/<số cuộc trò chuyện>/`, không mở
  công khai. Chỉ khách của cuộc trò chuyện đó và chủ trang mở được (`/api/chat/file`,
  `/api/admin/chat-file`). Thông tin file ở bảng `chat_files`.
- **Chỉ lưu 24 giờ.** Sau 24 giờ kể từ lúc gửi, file bị xoá khỏi R2 (lịch chạy mỗi giờ ở
  `wrangler.jsonc` → `triggers`, và mỗi lần có người gửi tệp mới). Tin nhắn vẫn còn nhưng chỗ ảnh /
  tệp ghi "Đã hết hạn". Cần giữ lâu thì tải về máy trong 24 giờ. Bản xem trước không chạy lịch,
  chỉ dọn khi có người gửi tệp.
- Kho R2 miễn phí 10 GB; xem dung lượng đã dùng ở Cloudflare → R2 → `bili-acoustic-files`.

## Xem được mật khẩu của khách không?
Không. Trang chỉ lưu bản băm (PBKDF2-SHA256), không lưu mật khẩu gốc, nên không ai đọc lại được,
kể cả chủ trang.

## Khách quên mật khẩu thì làm sao?
**Không xoá tài khoản**, vì sẽ mất danh sách sản phẩm đã mua. Thay vào đó:

1. Mở `/quan-ly/`, chọn khách, bấm **Tạo link đặt lại mật khẩu**, bấm **Chép link**.
2. Gửi link cho khách qua Zalo. Chỉ gửi cho đúng khách đó.
3. Khách mở link, tự đặt mật khẩu mới và được đăng nhập luôn. Tài khoản và sản phẩm giữ nguyên;
   mọi nơi khách đang đăng nhập bằng mật khẩu cũ bị đăng xuất.

Link dùng được một lần, hết hạn sau 24 giờ. Tạo link mới thì link cũ hết tác dụng.

CSDL cũng chặn việc xoá tài khoản còn sản phẩm: lệnh `DELETE FROM users …` sẽ báo lỗi
`FOREIGN KEY constraint failed`.

Xem danh sách tài khoản trong Console:
`SELECT id, email, name, datetime(created_at/1000, 'unixepoch') AS tao_luc FROM users ORDER BY id DESC;`

## Về sau
Quên mật khẩu qua email (khách tự bấm, không cần chủ trang) cần tên miền riêng đã xác minh trong Resend
(xem `docs/FORM_LIEN_HE.md`), vì chưa có tên miền thì Resend chỉ gửi được tới email chủ tài khoản.
