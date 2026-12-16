// =========================================================================
// Bili Acoustic — ảnh và tệp gửi trong khung trò chuyện (khách ↔ chủ trang).
//
// File cất trong kho riêng R2 (binding "FILES", cùng kho với bộ tài liệu .zip), khoá
// chat/<id cuộc trò chuyện>/<mã ngẫu nhiên>. Kho KHÔNG mở công khai; chỉ tải được qua Worker:
//   - khách: GET /api/chat/file?id=      (chỉ file trong cuộc trò chuyện của chính khách đó)
//   - chủ trang: GET /api/admin/chat-file?id=  (đã kiểm quyền chủ trang ở worker/admin.js)
// Mỗi file là một tin nhắn riêng; thông tin file ở bảng chat_files (worker/schema.js).
//
// An toàn: chỉ nhận các loại tệp trong TYPES (không HTML, SVG, JS, file chạy được). Loại tệp
// trả về lấy theo đuôi file ở bảng này, không theo trình duyệt gửi lên; ảnh còn được kiểm phần
// đầu file. Ảnh hiển thị ngay, các tệp khác luôn tải về (attachment) kèm CSP sandbox + nosniff.
// =========================================================================

import { json } from "./lib.js";
import { attachment } from "./files.js";

export const MAX_CHAT_FILE = 20 * 1024 * 1024; // 20 MB mỗi tệp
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
  big: "Tệp lớn hơn 20 MB. Bạn vui lòng gửi tệp nhỏ hơn, hoặc gửi qua email.",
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

async function readBytes(request, limit) {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return all;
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
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_CHAT_FILE) return { error: FILE_MSG.big, status: 413 };
  const bytes = await readBytes(request, MAX_CHAT_FILE);
  if (bytes === null) return { error: FILE_MSG.big, status: 413 };
  if (!bytes.byteLength) return { error: FILE_MSG.empty, status: 400 };
  const [mime, kind] = type;
  if (kind === "image" && !looksLikeImage(bytes, n.ext)) return { error: FILE_MSG.badImage, status: 400 };

  const rand = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
  const key = `${PREFIX}${convId}/${rand}`;
  await env.FILES.put(key, bytes, {
    httpMetadata: { contentType: mime },
    customMetadata: { name: encodeURIComponent(n.name), conv: String(convId) },
  });
  return { file: { key, name: n.name, mime, size: bytes.byteLength, kind } };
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
    message: { id: m.id, from: sender, body, at: m.at, file: publicFile({ fid: fileId, fname: f.name, fsize: f.size, fkind: f.kind }) },
  };
}

export const publicFile = r => r.fid ? { id: r.fid, name: r.fname, size: r.fsize, image: r.fkind === "image" } : null;

// Gửi file từ R2 về trình duyệt. Ảnh hiện ngay (trừ khi ?dl=1), tệp khác luôn tải về.
export async function serveChatFile(env, row, download, cache) {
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
