// =========================================================================
// Bili Acoustic — ảnh và tệp gửi trong khung trò chuyện (khách ↔ chủ trang).
//
// File cất trong kho riêng R2 (binding "FILES", cùng kho với bộ tài liệu .zip), khoá
// chat/<id cuộc trò chuyện>/<mã ngẫu nhiên>. Kho KHÔNG mở công khai; chỉ tải được qua Worker:
//   - khách: GET /api/chat/file?id=      (chỉ file trong cuộc trò chuyện của chính khách đó)
//   - chủ trang: GET /api/admin/chat-file?id=  (đã kiểm quyền chủ trang ở worker/admin.js)
// Mỗi file là một tin nhắn riêng; thông tin file ở bảng chat_files (worker/schema.js).
//
// Giữ 24 giờ: ảnh / tệp chỉ lưu KEEP_MS kể từ lúc gửi. Sau đó Worker xoá file trong R2
// (lịch chạy mỗi giờ ở wrangler.jsonc "triggers", và mỗi lần có người gửi tệp), dòng chat_files
// được giữ với r2_key = "gone:<id>" để khung chat ghi "đã hết hạn". Tin nhắn chữ không bị xoá.
// Tệp lớn được chuyển thẳng vào R2 (không đọc hết vào bộ nhớ); giới hạn 90 MB để dưới mức
// 100 MB mỗi yêu cầu của Cloudflare gói miễn phí.
//
// An toàn: chỉ nhận các loại tệp trong TYPES (không HTML, SVG, JS, file chạy được). Loại tệp
// trả về lấy theo đuôi file ở bảng này, không theo trình duyệt gửi lên; ảnh còn được kiểm phần
// đầu file. Ảnh hiển thị ngay, các tệp khác luôn tải về (attachment) kèm CSP sandbox + nosniff.
// =========================================================================

import { json } from "./lib.js";
import { attachment } from "./files.js";

export const MAX_CHAT_FILE = 90 * 1024 * 1024; // 90 MB mỗi tệp
export const KEEP_MS = 24 * 3600 * 1000;           // lưu 24 giờ
const GONE = "gone:";
const PREFIX = "chat/";

// đuôi → [Content-Type, "image" (hiện ngay trong khung chat) | "file" (tải về)]
export const TYPES = {
  jpg: ["image/jpeg", "image"], jpeg: ["image/jpeg", "image"], png: ["image/png", "image"],
  webp: ["image/webp", "image"], gif: ["image/gif", "image"],
  heic: ["image/heic", "file"], heif: ["image/heif", "file"],
  pdf: ["application/pdf", "file"],
  doc: ["application/msword", "file"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "file"],
  xls: ["application/vnd.ms-excel", "file"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "file"],
  ppt: ["application/vnd.ms-powerpoint", "file"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "file"],
  csv: ["text/csv; charset=utf-8", "file"], txt: ["text/plain; charset=utf-8", "file"],
  zip: ["application/zip", "file"], rar: ["application/vnd.rar", "file"], "7z": ["application/x-7z-compressed", "file"],
  wav: ["audio/wav", "file"], mp3: ["audio/mpeg", "file"], m4a: ["audio/mp4", "file"], flac: ["audio/flac", "file"],
  mp4: ["video/mp4", "file"], mov: ["video/quicktime", "file"],
};

export const FILE_MSG = {
  noBucket: "Kho lưu tệp chưa sẵn sàng. Bạn vui lòng gửi qua Zalo hoặc email.",
  empty: "Tệp trống hoặc chưa chọn tệp.",
  big: "Tệp lớn hơn 90 MB. Bạn vui lòng gửi tệp nhỏ hơn, hoặc gửi qua email.",
  noLength: "Trình duyệt không cho biết dung lượng tệp. Bạn tải lại trang rồi gửi lại.",
  broken: "Tệp gửi lên bị gián đoạn. Bạn thử gửi lại.",
  expired: "Ảnh / tệp này đã hết hạn (chỉ lưu 24 giờ).",
  type: "Chưa nhận loại tệp này. Nhận ảnh (JPG, PNG, WEBP, GIF, HEIC), PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, RAR, 7Z, âm thanh (WAV, MP3, M4A, FLAC) và video (MP4, MOV).",
  badImage: "Ảnh bị lỗi hoặc không đúng định dạng. Bạn thử chọn lại ảnh.",
  missing: "Tệp này không còn trong kho.",
};

// Tên file an toàn: bỏ đường dẫn và ký tự lạ, tối đa 120 ký tự, giữ đuôi.
export function safeFileName(raw) {
  let s = typeof raw === "string" ? raw : "";
  try { s = decodeURIComponent(s); } catch { s = ""; }
  s = s.normalize("NFC").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "").replace(/\s+/g, " ").trim();
  const dot = s.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = s.slice(dot + 1).toLowerCase();
  let base = s.slice(0, dot).trim();
  if (!base) return null;
  if ([...base].length > 110) base = [...base].slice(0, 110).join("");
  return { name: `${base}.${ext}`, ext };
}

// Đọc phần đầu luồng (đủ để kiểm ảnh), trả về phần đã đọc và reader để đọc tiếp.
async function readHead(body, want) {
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  while (size < want) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); size += value.byteLength;
  }
  const head = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { head.set(c, off); off += c.byteLength; }
  return { head, reader };
}

function looksLikeImage(b, ext) {
  const at = (i, s) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
  if (ext === "jpg" || ext === "jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (ext === "png") return b[0] === 0x89 && at(1, "PNG");
  if (ext === "gif") return at(0, "GIF8");
  if (ext === "webp") return at(0, "RIFF") && at(8, "WEBP");
  return true;
}

// Đọc file gửi lên (thân yêu cầu là nguyên file, tên ở header X-File-Name) và cất vào R2.
// Trả về { file } hoặc { error, status }.
export async function storeChatFile(request, env, convId) {
  if (!env.FILES) return { error: FILE_MSG.noBucket, status: 503 };
  const n = safeFileName(request.headers.get("X-File-Name"));
  if (!n) return { error: FILE_MSG.empty, status: 400 };
  const type = TYPES[n.ext];
  if (!type) return { error: FILE_MSG.type, status: 415 };
  const len = Number(request.headers.get("Content-Length"));
  if (!request.body || !Number.isFinite(len) || len < 0) return { error: FILE_MSG.noLength, status: 411 };
  if (len > MAX_CHAT_FILE) return { error: FILE_MSG.big, status: 413 };
  if (len === 0) return { error: FILE_MSG.empty, status: 400 };
  const [mime, kind] = type;
  const { head, reader } = await readHead(request.body, Math.min(len, 16));
  if (kind === "image" && !looksLikeImage(head, n.ext)) { await reader.cancel().catch(() => {}); return { error: FILE_MSG.badImage, status: 400 }; }

  // Phần đầu đã đọc + phần còn lại, qua FixedLengthStream để R2 biết đúng dung lượng.
  // Gửi thiếu hoặc thừa so với Content-Length thì R2 báo lỗi và không lưu gì.
  const { readable, writable } = new FixedLengthStream(len);
  const pump = (async () => {
    const w = writable.getWriter();
    try {
      await w.write(head);
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await w.write(value);
      }
      await w.close();
    } catch (e) { await w.abort(e).catch(() => {}); throw e; }
  })();

  const rand = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
  const key = `${PREFIX}${convId}/${rand}`;
  try {
    await Promise.all([
      env.FILES.put(key, readable, {
        httpMetadata: { contentType: mime },
        customMetadata: { name: encodeURIComponent(n.name), conv: String(convId) },
      }),
      pump,
    ]);
  } catch {
    await env.FILES.delete(key).catch(() => {});
    return { error: FILE_MSG.broken, status: 400 };
  }
  return { file: { key, name: n.name, mime, size: len, kind } };
}

export const fileMessageText = f => `${f.kind === "image" ? "Đã gửi ảnh" : "Đã gửi tệp"}: ${f.name}`;

// Lưu tin nhắn + dòng chat_files trong một lần ghi. Trả về { message, fileId }.
export async function insertFileMessage(env, convId, sender, f, now, extra = []) {
  const body = fileMessageText(f);
  const res = await env.DB.batch([
    env.DB.prepare("INSERT INTO chat_messages (conv_id, sender, body, at) VALUES (?, ?, ?, ?) RETURNING id, at").bind(convId, sender, body, now),
    env.DB.prepare(`INSERT INTO chat_files (conv_id, message_id, sender, r2_key, name, mime, size, kind, at)
      VALUES (?, last_insert_rowid(), ?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(convId, sender, f.key, f.name, f.mime, f.size, f.kind, now),
    ...extra,
  ]);
  const m = res[0].results[0];
  const fileId = res[1].results[0].id;
  return {
    body,
    message: { id: m.id, from: sender, body, at: m.at, file: publicFile({ fid: fileId, fname: f.name, fsize: f.size, fkind: f.kind, fat: now, fkey: f.key }, now) },
  };
}

export const isExpired = (key, at, now = Date.now()) => key.startsWith(GONE) || at <= now - KEEP_MS;

// Thông tin file gửi cho trình duyệt (không có khoá R2). expiresAt: thời điểm file bị xoá.
export const publicFile = (r, now = Date.now()) => r.fid ? {
  id: r.fid, name: r.fname, size: r.fsize, image: r.fkind === "image",
  expiresAt: r.fat + KEEP_MS, expired: isExpired(r.fkey, r.fat, now),
} : null;

// Xoá khỏi R2 các file đã quá 24 giờ, đánh dấu dòng chat_files là đã xoá. Mỗi lần tối đa 5 x 500 file.
export async function purgeExpiredChatFiles(env, now = Date.now()) {
  if (!env.FILES || !env.DB) return 0;
  let total = 0;
  for (let round = 0; round < 5; round++) {
    const { results } = await env.DB.prepare(
      `SELECT id, r2_key FROM chat_files WHERE at <= ? AND r2_key NOT LIKE '${GONE}%' ORDER BY id LIMIT 500`
    ).bind(now - KEEP_MS).all();
    if (!results.length) break;
    await env.FILES.delete(results.map(r => r.r2_key));
    await env.DB.batch(results.map(r => env.DB.prepare("UPDATE chat_files SET r2_key = ? WHERE id = ?").bind(GONE + r.id, r.id)));
    total += results.length;
    if (results.length < 500) break;
  }
  return total;
}

// Gửi file từ R2 về trình duyệt. Ảnh hiện ngay (trừ khi ?dl=1), tệp khác luôn tải về.
export async function serveChatFile(env, row, download, cache) {
  if (isExpired(row.r2_key, row.at)) return json({ ok: false, error: FILE_MSG.expired, expired: true }, 410);
  const obj = env.FILES ? await env.FILES.get(row.r2_key) : null;
  if (!obj) return json({ ok: false, error: FILE_MSG.missing }, 404);
  const inline = row.kind === "image" && !download;
  return new Response(obj.body, {
    headers: {
      "Content-Type": row.mime,
      "Content-Length": String(obj.size),
      "Content-Disposition": inline ? attachment(row.name).replace(/^attachment/, "inline") : attachment(row.name),
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

export async function fileRow(env, id) {
  return env.DB.prepare("SELECT * FROM chat_files WHERE id = ?").bind(id).first();
}
