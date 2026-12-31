// =========================================================================
// Bili Acoustic — bộ tài liệu tải về (file .zip) cất trong kho riêng R2, binding "FILES".
//
// Kho R2 KHÔNG mở công khai: không có đường dẫn nào tới file ngoài Worker này.
//   - Khách tải: GET /api/auth/download?item=<id> (worker/auth.js). Mỗi lần tải, Worker kiểm
//     phiên đăng nhập và kiểm khách đang có sản phẩm đó (bảng purchases, chưa thu hồi).
//   - Khách đọc trên web: GET /api/auth/read?item=<id>, cùng cách kiểm quyền; chỉ gửi file PDF
//     nằm trong bộ .zip (worker/zip.js).
//   - Chủ trang tải file lên / thay file: trang /quan-ly/ → POST /api/admin/bundle?item=<id>
//     (worker/admin.js).
// Mỗi sản phẩm có tối đa một file, khoá trong kho là bundles/<id>.zip; tên file gốc lưu kèm
// để khách tải về đúng tên.
// =========================================================================

export const MAX_BUNDLE_BYTES = 95 * 1024 * 1024; // Cloudflare nhận tối đa 100 MB mỗi lần gửi lên
const PREFIX = "bundles/";

export const bundleKey = id => `${PREFIX}${id}.zip`;

// Map id → { name, size, etag, uploadedAt } cho mọi file đang có trong kho.
export async function listBundles(env) {
  const out = new Map();
  if (!env.FILES) return out;
  let cursor;
  do {
    const page = await env.FILES.list({ prefix: PREFIX, cursor, include: ["customMetadata"] });
    for (const o of page.objects) {
      const id = o.key.slice(PREFIX.length).replace(/\.zip$/, "");
      out.set(id, { name: (o.customMetadata && o.customMetadata.name) || `${id}.zip`, size: o.size, etag: o.etag, uploadedAt: o.uploaded.getTime() });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

// Tên file an toàn để lưu và gửi kèm: bỏ đường dẫn, ký tự lạ; luôn đuôi .zip.
export function safeZipName(raw, fallback) {
  let s = typeof raw === "string" ? raw : "";
  try { s = decodeURIComponent(s); } catch { s = ""; }
  s = s.normalize("NFC").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "").replace(/\s+/g, " ").trim();
  if (!/\.zip$/i.test(s)) s = s ? `${s}.zip` : "";
  if (!s || s.length > 150) s = fallback;
  return s;
}

// Header Content-Disposition cho cả trình duyệt cũ (tên ASCII) lẫn tên có dấu (RFC 5987).
export function attachment(name) {
  const ascii = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
