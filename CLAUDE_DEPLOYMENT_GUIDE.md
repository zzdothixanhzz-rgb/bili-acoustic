# CLAUDE_DEPLOYMENT_GUIDE.md — Hướng dẫn lâu dài cho Claude khi làm việc với website Bili Acoustic

> File này dành cho Claude (Claude Desktop / Claude Code) và cho chủ dự án.
> Khi cập nhật URL hoặc hạ tầng, sửa ngay file này trong cùng commit.

## 1. Thông tin dự án

| Mục | Giá trị |
|---|---|
| Tên | Bili Acoustic — tài liệu, khoá học, dịch vụ đo kiểm âm thanh |
| GitHub repo | https://github.com/zzdothixanhzz-rgb/bili-acoustic (private) |
| Production URL | https://bili-acoustic.zzdothixanhzz.workers.dev |
| Preview URL | Bật trong Settings → Builds → *Non-production branch builds* (mỗi nhánh có một preview URL) |
| Hosting | Cloudflare **Workers static assets** (gói Free), kết nối GitHub qua Workers Builds. Cấu hình trong `wrangler.jsonc` |
| Nhánh production | `main` |
| Backend / API | Worker `worker/index.js`, chỉ chạy cho `/api/*` (`run_worker_first`). `GET /api/contact/config` trả site key Turnstile; `POST /api/contact` nhận form Liên hệ / Đặt lịch khảo sát, xác minh Turnstile rồi gửi email qua Resend. Mọi đường dẫn khác phục vụ thẳng từ `dist/` |
| Database | Không có |
| Biến môi trường | 4 secret (Cloudflare → Workers & Pages → bili-acoustic → Settings → Variables and Secrets, loại Secret): `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `CONTACT_TO_EMAIL`, `TURNSTILE_SITE_KEY`. Không có giá trị nào trong repo. Local: `.dev.vars` (chép từ `.dev.vars.example`). Hướng dẫn: `docs/FORM_LIEN_HE.md` |

## 2. Kiến trúc & công nghệ

- Website tĩnh 1 trang: HTML + CSS + JavaScript thuần (ES module), build bằng **Vite 6**, Node 22.
- `index.html`: toàn bộ khung trang (header, showroom, các section, footer, giỏ hàng, trình đọc).
- `src/style.css`: toàn bộ giao diện. Bảng màu nằm trong biến CSS ở `:root` (`--ink`, `--gold`, `--champagne`…).
- `src/data.js`: **nội dung**, gồm `DOCS` (tài liệu), `COURSES`, `NEWS`, `CATS` (quầy), `HOT` (vùng bấm trên ảnh showroom, toạ độ 0–1).
- `src/main.js`: hành vi gồm lọc quầy, tìm kiếm, giỏ hàng (trong bộ nhớ), trình đọc tài liệu, menu mobile, toast, tooltip.
- `src/contact.js`: form Liên hệ / Đặt lịch khảo sát (`#dat-lich`). Tải script Turnstile khi form sắp vào màn hình, gửi JSON tới `/api/contact`.
- `worker/index.js`: Worker cho `/api/*` (validate, kiểm tra Origin, honeypot, Turnstile, gửi email Resend từ `onboarding@resend.dev`).
- `public/`: copy nguyên vào `dist/`. Gồm `showroom.jpg`, `favicon.svg`, `_headers` (header bảo mật/cache), `robots.txt`.
  - `public/docs/<thu-muc>/cover-01.jpg` và `p-01.jpg … p-03.jpg` (3 trang đọc thử, 1000×1416). PDF đầy đủ KHÔNG đặt ở đây: nó nằm trong bộ .zip ở kho R2 riêng.
- `scripts/check-assets.mjs`: chạy trước build. Báo lỗi nếu thiếu file mà `data.js` tham chiếu, có file > 25 MiB, hoặc có PDF / zip / Excel / Word / ảnh trang sau phần đọc thử trong `public/`.
- `.github/workflows/ci.yml`: CI chạy build và quét secret. CI không deploy.

## 3. Lệnh

```bash
npm install          # lần đầu / sau khi đổi package.json
npm run dev          # http://localhost:5173
npm run check        # chỉ kiểm tra tài nguyên
npm run build        # check + build → dist/
npm run preview      # xem dist tại http://localhost:4173

# Thử cả API (/api/*) trên máy:
cp .dev.vars.example .dev.vars   # test key công khai của Turnstile, Resend để trống
npm run build
npx wrangler dev                 # http://localhost:8787
```

`npm run dev` (Vite) không chạy Worker, nên form sẽ hiện "Form chưa được cấu hình". Đó là bình thường.

Trên Windows (PowerShell) dùng đúng các lệnh trên. Nếu `npm` bị chặn bởi ExecutionPolicy thì gọi `npm.cmd`.

## 4. Cấu hình Cloudflare (Workers Builds)

Build command `npm run build` · Deploy command `npx wrangler deploy` · Root trống · Production branch `main`.
`wrangler.jsonc`: `main = worker/index.js`, `assets.directory = ./dist`, `assets.binding = ASSETS`, `assets.run_worker_first = ["/api/*"]`, `keep_vars = true` (deploy không xoá secret đã nhập trên Dashboard). Request ngoài `/api/*` có file trong `dist/` thì không đi qua Worker, `public/_headers` có hiệu lực. File không có thì Worker trả 404 với `Cache-Control: no-store`, để trình duyệt mở trang đúng lúc đang chuyển bản không lưu lỗi đó lại (`scripts/check-deploy-gap.mjs` thử tình huống này trong CI).
Worker dùng quota Workers Free (100.000 request/ngày); chỉ `/api/*` mới tính.
Nhánh khác `main`: Workers Builds chạy `npx wrangler preview` (open beta), nên `wrangler.jsonc` **phải có** `"previews": {}`, thiếu khối này thì build nhánh lỗi. Preview có secret riêng (Dashboard → Previews, hoặc `npx wrangler preview secret put`), không dùng secret production.
Build lỗi thì bước deploy không chạy, nên bản đang chạy giữ nguyên.
Giới hạn Free: 20.000 file và 25 MiB mỗi file.

## 5. Quy trình Git khi thay đổi (bắt buộc)

1. `git pull origin main` để lấy bản mới nhất.
2. Đọc các file liên quan, xác định đúng file cần sửa.
3. Thay đổi **nhỏ / an toàn** (sửa chữ, giá, thêm tin tức, thêm tài liệu): làm trực tiếp trên `main`.
   Thay đổi **có rủi ro** (đổi bố cục, sửa `main.js`, thêm backend, nâng cấp Vite): tạo nhánh `git switch -c feat/<mo-ta>`, push, gửi link Preview cho chủ dự án duyệt, chỉ merge vào `main` khi được đồng ý.
4. Sửa code, giữ nguyên chức năng khác, không sửa lan sang phần không liên quan.
5. `npm run build`: phải thành công. Nếu đổi giao diện, chạy `npm run preview` và kiểm tra cả desktop lẫn mobile (390px).
6. `git status` và `git diff --staged`: không có `node_modules/`, `dist/`, `.env`, `.dev.vars`, file lạ hay secret.
7. Commit theo dạng `feat: …`, `fix: …`, `content: …`, `docs: …`, `chore: …` và mô tả bằng tiếng Việt.
8. `git push`.
9. Chờ Cloudflare build xong (khoảng 1–2 phút). Mở production URL (hoặc preview URL), kiểm tra đúng phần vừa sửa.
10. Báo kết quả gồm: đã sửa gì, commit nào, URL đã kiểm tra.

## 6. Công thức thay đổi hay gặp

- **Sửa giá / mô tả / thêm tin tức / khoá học:** chỉ sửa `src/data.js`.
- **Thêm tài liệu mới:**
  1. Giữ PDF ngoài repo. Xuất 3 trang đọc thử: `pdftoppm -jpeg -jpegopt quality=85 -scale-to-x 1000 -scale-to-y 1416 -f 1 -l 3 <ten>.pdf public/docs/<thu-muc>/p` (tạo `p-01.jpg…p-03.jpg`). Ảnh bìa `cover-01.jpg` rộng 400–480px.
  2. Thêm 1 dòng vào `DOCS` với `id` mới (`d13`…), `cat` thuộc `aut|loa|fix|thd|data`, và `read.pages` bằng tổng số trang của tài liệu (trang hiện "3 trang đầu trong N trang").
  3. `npm run build` để script kiểm tra đủ file.
  4. Chủ trang nén PDF + file kèm thành .zip rồi tải lên ở `/quan-ly/` → Bộ tài liệu tải về.
- **Đổi màu:** sửa biến trong `:root` của `src/style.css`.
- **Đổi vùng bấm showroom:** sửa `HOT` trong `data.js` (toạ độ tỉ lệ 0–1 theo ảnh 1800×900).

## 7. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp / cách xử lý |
|---|---|
| Cloudflare build lỗi ở bước check | Thiếu file mà `data.js` tham chiếu. Xem log dòng `THIẾU:` |
| Build lỗi "file too large" | Có file > 25 MiB. Nén PDF lại hoặc chuyển sang R2 |
| Trang trắng sau deploy | Mở DevTools Console. Thường do lỗi cú pháp trong `main.js` hoặc `data.js` |
| Ảnh 404 trên production | Sai hoa/thường trong tên file. Cloudflare phân biệt chữ hoa và chữ thường, Windows thì không |
| Font hiển thị sai | Google Fonts bị chặn ở mạng đó. Không phải lỗi của site |
| `npm` không chạy trên Windows | Cài Node 22 LTS từ nodejs.org, mở lại terminal |
| Form báo "chưa được cấu hình" | Thiếu một trong 4 secret. Xem `docs/FORM_LIEN_HE.md` |
| Form báo lỗi xác minh / lỗi hệ thống | Sai cặp key Turnstile, hostname chưa thêm vào widget, hoặc Resend từ chối (xem Resend → Logs). Log Worker: Dashboard → bili-acoustic → Logs (không chứa dữ liệu khách) |
| Push bị từ chối | Chạy `git pull --rebase origin main` rồi push lại. Không dùng `--force` |

## 8. Rollback

Dashboard Cloudflare → Workers & Pages → bili-acoustic → **Deployments** → chọn version cũ → **Rollback**. Sau đó `git revert <commit>` rồi push để mã nguồn khớp. Chi tiết xem `DEPLOYMENT.md` mục 4.

## 9. Quy tắc bất biến

- Không đưa API key, mật khẩu, token vào `src/`, `public/`, `index.html` hay commit. Secret chỉ để trong Cloudflare Variables and Secrets hoặc `.dev.vars`.
- Không xoá hay đơn giản hoá chức năng có sẵn khi chưa được yêu cầu.
- Không `git push --force` lên `main`. Không xoá lịch sử Git.
- Không đăng ký hay nâng cấp dịch vụ trả phí khi chưa được chủ dự án đồng ý.
- Không báo "đã deploy xong" khi chưa tự mở production URL kiểm tra.
- Mọi file trong `public/` đều công khai. Không đặt tài liệu riêng tư vào đó.
