# CLAUDE.md — Bili Acoustic website

Website tĩnh (HTML/CSS/JS thuần + Vite 6, Node 22), deploy lên **Cloudflare Workers (static assets)** qua GitHub (Workers Builds). Cấu hình nằm trong `wrangler.jsonc`.
Có Worker `worker/index.js` chỉ chạy cho `/api/*` (form Liên hệ / Đặt lịch khảo sát: Turnstile + Resend; tài khoản khách `/api/auth/*` trong `worker/auth.js`, lưu ở D1 binding `DB`). Mọi đường dẫn khác phục vụ thẳng từ `dist/`.
Tài khoản khách chỉ để đăng nhập và xem sản phẩm đã mua (bảng `purchases`); không có quyền quản trị hay API sửa nội dung. Trang `/quan-ly/` + `/api/admin/*` (`worker/admin.js`) chỉ cho email trong bảng `site_owners`, bảng này chỉ chủ dự án tự ghi trong D1 Console; không thêm API nào ghi vào nó. Cấu trúc CSDL: `worker/schema.js` (chỉ thêm bảng, không sửa dòng cũ). Không xoá tài khoản khách: xem `docs/TAI_KHOAN_KHACH.md`.
Bộ tài liệu .zip cho khách đã mua: kho R2 riêng `bili-acoustic-files` (binding `FILES`, `worker/files.js`), không mở công khai; khách tải qua `/api/auth/download` (kiểm phiên + `purchases` mỗi lần), hoặc bấm Đọc trên kệ sách để đọc trọn trên web: `/api/auth/read` (kiểm như trên) gửi đúng file PDF trong bộ .zip, `worker/zip.js` đọc mục lục .zip từ R2, `src/reader.js` giải nén và vẽ bằng `pdfjs-dist` (chỉ tải khi bấm Đọc); chủ trang tải lên ở `/quan-ly/`. Không đặt file bán vào `public/`: chỉ ảnh bìa và 3 trang đọc thử (`PREVIEW_PAGES`), build sẽ báo lỗi nếu có PDF hay trang sau đó.
Trò chuyện trực tiếp: khung "Cần tư vấn trực tiếp?" (`src/chat.js`) gọi `/api/chat/*` (`worker/chat.js`), chủ trang trả lời ở mục Tin nhắn trò chuyện của `/quan-ly/` (`/api/admin/chat*`). Khách vãng lai giữ cuộc trò chuyện bằng mã trong localStorage (CSDL chỉ lưu SHA-256); hỏi tin mới bằng polling, không WebSocket. Ảnh / tệp trong trò chuyện: `worker/chatfiles.js` (loại tệp cho phép, 90 MB, chuyển thẳng vào R2), cất ở R2 `FILES` khoá `chat/<id cuộc>/…`, bảng `chat_files`; tự xoá sau 24 giờ (cron mỗi giờ trong `wrangler.jsonc` + mỗi lần có tệp mới), dòng đã xoá có `r2_key` = `gone:<id>`; chỉ khách của cuộc đó và chủ trang tải được.
App điện thoại "Bili_Acoustics": `/quan-ly/` cài được (PWA: `public/quan-ly/manifest.webmanifest`, `sw.js`, biểu tượng tạo bằng `scripts/app-icons.py`); mỗi tin của khách gửi Web Push tới máy chủ trang đã bật thông báo (`worker/push.js`, khoá VAPID tự tạo trong D1 bảng `push_vapid`, máy ở `push_subscriptions`). Hướng dẫn: `docs/APP_DIEN_THOAI.md`.
Thanh toán: nút Thanh toán tạo đơn (bảng `orders`, `worker/orders.js`) với mã `BILI` + 8 số và mã QR VietQR (`worker/vietqr.js`, `src/checkout.js`); chủ trang bấm Đã nhận tiền ở `/quan-ly/` thì sản phẩm được cấp. Tài khoản nhận tiền chỉ ở biến Cloudflare `PAY_BANK_BIN`, `PAY_BANK_NAME`, `PAY_ACCOUNT_NO`, `PAY_ACCOUNT_NAME` (chủ dự án tự nhập), không ghi vào mã nguồn: xem `docs/THANH_TOAN.md`.
Nhạc / video ở sảnh: bấm vào cặp loa trên ảnh showroom thì phát trong cửa sổ nổi (`src/player.js`), danh sách do chủ trang cài ở `/quan-ly/` (`worker/tracks.js`, bảng `tracks`, file ở R2 `FILES` khoá `music/…`, tải lên từng phần nên được quá 100 MB). Cố ý không có chú thích hay `title` nào chỉ cho khách bấm loa / phóng to. Xem `docs/NHAC_SANH.md`.
Ngôn ngữ VI / EN / CN trên trang chính: `src/i18n.js` (nút chọn `#lang` ở đầu trang, nhớ trong localStorage `bili_lang`). Tiếng Việt trong `index.html`, `src/*.js`, `src/data.js`, `src/news.js` và câu báo lỗi của Worker là bản gốc và là khoá tra; bản dịch ở `src/lang/en.js`, `src/lang/cn.js`, bài viết ở `src/lang/en-news.js`, `src/lang/cn-news.js`. Thêm / sửa câu tiếng Việt thì sửa cả bản dịch (đổi câu gốc là đổi khoá); chữ do JavaScript tạo phải qua `t()` hoặc `setText()`. `npm run check` liệt kê câu còn thiếu (không chặn build, câu thiếu hiện tiếng Việt). Email gửi chủ trang, `/quan-ly/`, ảnh bìa và PDF giữ tiếng Việt.
Secret: `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `CONTACT_TO_EMAIL`, `TURNSTILE_SITE_KEY` — chỉ nhập trên Cloudflare (chủ dự án tự làm, xem `docs/FORM_LIEN_HE.md`).
Production: https://bili-acoustic.zzdothixanhzz.workers.dev · Repo: https://github.com/zzdothixanhzz-rgb/bili-acoustic Hướng dẫn đầy đủ: `CLAUDE_DEPLOYMENT_GUIDE.md`.

## Mỗi lần làm việc
1. `git pull origin main` trước khi sửa.
2. Nội dung (giá, tài liệu, khoá học) → `src/data.js`; bài viết Tin tức & ghi chép → `src/news.js`; kèm bản dịch EN / CN trong `src/lang/`. Giao diện → `src/style.css`. Hành vi → `src/main.js` (form liên hệ: `src/contact.js`; đăng nhập khách: `src/account.js`). Khung trang → `index.html`. API → `worker/index.js`.
3. Chỉ sửa đúng phần được yêu cầu. Giữ nguyên giao diện và mọi chức năng khác.
4. Thay đổi rủi ro → nhánh `feat/...` + Preview URL → chờ chủ dự án duyệt rồi mới merge vào `main`.
5. `npm run build` phải thành công. Thay đổi giao diện → kiểm tra desktop và mobile 390px.
6. Xem `git diff --staged`: không secret, không `dist/`, `node_modules/`, `.env*`, `.dev.vars`.
7. Commit `feat|fix|content|docs|chore: <mô tả tiếng Việt>` → `git push`.
8. Chờ Cloudflare deploy, tự mở URL kiểm tra, rồi báo kết quả kèm URL.

## Cấm
- Đưa secret vào mã nguồn hay commit. `public/` là công khai.
- `git push --force` lên `main`, xoá lịch sử.
- Đăng ký dịch vụ trả phí khi chưa được đồng ý.
- Báo đã deploy mà chưa kiểm tra URL thật.

## Build
`npm run build` → `dist/`. Cloudflare Workers Builds: build `npm run build`, deploy `npx wrangler deploy`, nhánh `main`. Thử deploy mà không upload: `npx wrangler deploy --dry-run`.
Test API local: `cp .dev.vars.example .dev.vars` (test key Turnstile) → `npm run build` → `npx wrangler dev` → http://localhost:8787.
