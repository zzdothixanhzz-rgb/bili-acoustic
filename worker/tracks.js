// =========================================================================
// Bili Acoustic — nhạc và video ở sảnh: khách bấm vào cặp loa tháp trên ảnh showroom thì phát
// (cửa sổ nổi ở src/player.js). Chủ trang cài ở /quan-ly/, mục "Nhạc và video ở sảnh".
//
// Công khai (ai cũng nghe / xem được):
//   GET  /api/tracks              → { tracks: [{ id, title, kind }] } theo thứ tự phát
//   GET  /api/tracks/<id>         → file nhạc / video, có Range (tua được, không phải tải hết)
// Chủ trang (worker/admin.js đã kiểm quyền trước khi gọi vào đây):
//   GET  /api/admin/tracks        → như trên, kèm tên file, dung lượng, ngày cài
//   POST /api/admin/track-start   → { name, size } bắt đầu tải lên → { key, upload, partSize }
//   POST /api/admin/track-part?key=&upload=&n=  → thân là một phần của file
//   POST /api/admin/track-finish  → { key, upload, parts, name, title } ghép lại, thêm cuối danh sách
//   POST /api/admin/track-cancel  → { key, upload } bỏ lần tải lên dở
//   POST /api/admin/track-rename  → { id, title }
//   POST /api/admin/track-move    → { id, dir: -1 | 1 } lên / xuống một bậc
//   POST /api/admin/track-delete  → { id } xoá hẳn khỏi danh sách và khỏi kho
//
// File cất ở kho R2 "FILES", khoá music/<mã ngẫu nhiên>.<đuôi>; thông tin ở bảng tracks (worker/schema.js).
// Tải lên theo từng phần (R2 multipart) nên file được lớn hơn mức 100 MB mỗi yêu cầu của Cloudflare gói
// miễn phí. Lần tải lên bỏ dở thì R2 tự dọn sau 7 ngày. Chỉ nhận nhạc / video trong TYPES; loại file trả
// về lấy theo bảng này, không theo trình duyệt gửi lên.
// =========================================================================

import { json } from "./lib.js";
import { ensureSchema } from "./schema.js";
import { cleanLine } from "./auth.js";
import { safeFileName } from "./chatfiles.js";

export const PART_BYTES = 10 * 1024 * 1024; // mọi phần bằng nhau, trừ phần cuối (R2 yêu cầu, tối thiểu 5 MB)
export const MAX_TRACK_BYTES = 500 * 1024 * 1024;
const MAX_TRACKS = 100;
const PREFIX = "music/";
const KEY_RE = /^music\/[0-9a-f]{32}\.([a-z0-9]{2,4})$/;

const at = (b, i, s) => [...s].every((ch, k) => b[i + k] === ch.charCodeAt(0));
const isMpeg = b => at(b, 0, "ID3") || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0);
const isMp4 = b => at(b, 4, "ftyp");
// đuôi → [Content-Type, loại, kiểm phần đầu file]
const TYPES = {
  mp3: ["audio/mpeg", "audio", isMpeg],
  m4a: ["audio/mp4", "audio", isMp4],
  aac: ["audio/aac", "audio", isMpeg],
  wav: ["audio/wav", "audio", b => at(b, 0, "RIFF") && at(b, 8, "WAVE")],
  flac: ["audio/flac", "audio", b => at(b, 0, "fLaC") || at(b, 0, "ID3")],
  ogg: ["audio/ogg", "audio", b => at(b, 0, "OggS")],
  mp4: ["video/mp4", "video", isMp4],
  webm: ["video/webm", "video", b => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3],
};

const MSG = {
  notFound: "Không tìm thấy.",
  method: "Phương thức không được hỗ trợ.",
  noBucket: "Kho riêng R2 chưa được gắn vào trang, nên chưa cài nhạc được.",
  type: "Chưa nhận loại file này. Nhận nhạc MP3, M4A, AAC, WAV, FLAC, OGG và video MP4, WEBM.",
  empty: "File trống hoặc chưa chọn file.",
  big: "File lớn hơn 500 MB.",
  many: "Đã có 100 bài. Xoá bớt rồi cài thêm.",
  broken: "File tải lên bị gián đoạn. Bạn thử tải lại.",
  content: "Nội dung file không đúng với đuôi file, nên chưa cài được.",
  title: "Tên bài cần từ 1 đến 120 ký tự.",
  gone: "Bài này không còn trong danh sách.",
};
const fail = (error, status) => json({ ok: false, error }, status);

const listRows = async db => (await db.prepare("SELECT * FROM tracks ORDER BY pos, id").all()).results;

/* ---------- công khai ---------- */

export async function handleTracks(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ ok: false, error: MSG.method }, 405, { Allow: "GET, HEAD" });
  if (!env.DB || !env.FILES) return json({ ok: true, tracks: [] });
  await ensureSchema(env.DB);
  if (url.pathname === "/api/tracks") {
    const rows = await listRows(env.DB);
    return json({ ok: true, tracks: rows.map(r => ({ id: r.id, title: r.title, kind: r.kind })) });
  }
  const m = /^\/api\/tracks\/(\d{1,12})$/.exec(url.pathname);
  const row = m && await env.DB.prepare("SELECT * FROM tracks WHERE id = ?").bind(Number(m[1])).first();
  if (!row) return fail(MSG.notFound, 404);
  return serve(request, env, row);
}

// "bytes=a-b", "bytes=a-", "bytes=-n" → { offset, length }; null: gửi cả file; "bad": ngoài phạm vi.
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header || "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const n = Math.min(Number(m[2]), size);
    return n > 0 ? { offset: size - n, length: n } : "bad";
  }
  const from = Number(m[1]), to = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[2] && Number(m[2]) < from) return null;
  return from < size ? { offset: from, length: to - from + 1 } : "bad";
}

async function serve(request, env, row) {
  const headers = {
    "Content-Type": row.mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400", // mỗi số id chỉ ứng với một file, không bao giờ thay ruột
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
  };
  const range = parseRange(request.headers.get("Range"), row.size);
  if (range === "bad") return new Response(null, { status: 416, headers: { ...headers, "Cache-Control": "no-store", "Content-Range": `bytes */${row.size}` } });
  headers["Content-Length"] = String(range ? range.length : row.size);
  if (range) headers["Content-Range"] = `bytes ${range.offset}-${range.offset + range.length - 1}/${row.size}`;
  const status = range ? 206 : 200;
  if (request.method === "HEAD") return new Response(null, { status, headers });
  const obj = await env.FILES.get(row.r2_key, range ? { range } : undefined);
  if (!obj) return fail(MSG.notFound, 404);
  return new Response(obj.body, { status, headers });
}

/* ---------- chủ trang ---------- */

export async function adminTracks(env) {
  const rows = await listRows(env.DB);
  return json({
    ok: true,
    enabled: Boolean(env.FILES),
    maxBytes: MAX_TRACK_BYTES,
    tracks: rows.map(r => ({ id: r.id, title: r.title, kind: r.kind, name: r.name, size: r.size, at: r.created_at })),
  });
}

function fileType(raw) {
  const n = safeFileName(encodeURIComponent(typeof raw === "string" ? raw : ""));
  return n && Object.hasOwn(TYPES, n.ext) ? { ...n, type: TYPES[n.ext] } : null;
}

export async function trackStart(env, body) {
  if (!env.FILES) return fail(MSG.noBucket, 503);
  const f = fileType(body.name);
  if (!f) return fail(MSG.type, 415);
  if (!Number.isSafeInteger(body.size) || body.size <= 0) return fail(MSG.empty, 400);
  if (body.size > MAX_TRACK_BYTES) return fail(MSG.big, 413);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM tracks").first();
  if (n.n >= MAX_TRACKS) return fail(MSG.many, 409);
  const rand = [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, "0")).join("");
  const key = `${PREFIX}${rand}.${f.ext}`;
  const up = await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: f.type[0] } });
  return json({ ok: true, key, upload: up.uploadId, partSize: PART_BYTES }, 201);
}

const validUpload = (key, upload) => typeof key === "string" && KEY_RE.test(key) && typeof upload === "string" && upload.length > 0 && upload.length < 2000;

export async function trackPart(request, env, url) {
  if (!env.FILES) return fail(MSG.noBucket, 503);
  const key = url.searchParams.get("key"), upload = url.searchParams.get("upload"), n = Number(url.searchParams.get("n"));
  const len = Number(request.headers.get("Content-Length"));
  if (!validUpload(key, upload) || !Number.isInteger(n) || n < 1 || n > Math.ceil(MAX_TRACK_BYTES / PART_BYTES)) return fail(MSG.broken, 400);
  if (!request.body || !(len > 0) || len > PART_BYTES) return fail(MSG.broken, 400);
  try {
    const part = await env.FILES.resumeMultipartUpload(key, upload).uploadPart(n, request.body);
    return json({ ok: true, part: { partNumber: part.partNumber, etag: part.etag } });
  } catch (err) {
    console.error("track_part", err && err.name);
    return fail(MSG.broken, 400);
  }
}

export async function trackFinish(env, owner, body, log) {
  if (!env.FILES) return fail(MSG.noBucket, 503);
  const f = fileType(body.name), title = trackTitle(body.title);
  if (!f) return fail(MSG.type, 415);
  if (!title) return fail(MSG.title, 400);
  if (!validUpload(body.key, body.upload) || KEY_RE.exec(body.key)[1] !== f.ext) return fail(MSG.broken, 400);
  const parts = Array.isArray(body.parts) ? body.parts.map(p => ({ partNumber: Number(p && p.partNumber), etag: String(p && p.etag) })) : [];
  if (!parts.length) return fail(MSG.broken, 400);
  try {
    await env.FILES.resumeMultipartUpload(body.key, body.upload).complete(parts);
  } catch (err) {
    console.error("track_finish", err && err.name);
    return fail(MSG.broken, 400);
  }
  // Từ đây file đã nằm trong kho: có lỗi gì thì xoá đi, không để file mồ côi.
  try {
    const head = await env.FILES.get(body.key, { range: { offset: 0, length: 16 } });
    const bytes = new Uint8Array(await head.arrayBuffer());
    if (head.size > MAX_TRACK_BYTES || !f.type[2](bytes)) {
      await env.FILES.delete(body.key);
      return fail(head.size > MAX_TRACK_BYTES ? MSG.big : MSG.content, 400);
    }
    const now = Date.now();
    const row = await env.DB.prepare(
      `INSERT INTO tracks (title, kind, name, mime, size, r2_key, pos, created_at, created_by)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, COALESCE(MAX(pos), 0) + 1, ?7, ?8 FROM tracks RETURNING id`
    ).bind(title, f.type[1], f.name, f.type[0], head.size, body.key, now, owner.email).first();
    await log(env, owner, "track_add", null, `${row.id} · ${title} · ${f.name} · ${head.size} byte`, now);
    return json({ ok: true, id: row.id }, 201);
  } catch (err) {
    await env.FILES.delete(body.key).catch(() => {});
    throw err;
  }
}

export async function trackCancel(env, body) {
  if (env.FILES && validUpload(body.key, body.upload)) await env.FILES.resumeMultipartUpload(body.key, body.upload).abort().catch(() => {});
  return json({ ok: true });
}

function trackTitle(v) {
  const s = cleanLine(v);
  return s && [...s].length <= 120 ? s : null;
}

export async function trackRename(env, body) {
  const title = trackTitle(body.title);
  if (!title) return fail(MSG.title, 400);
  const r = await env.DB.prepare("UPDATE tracks SET title = ? WHERE id = ? RETURNING id").bind(title, Number(body.id) || 0).first();
  return r ? json({ ok: true }) : fail(MSG.gone, 404);
}

export async function trackMove(env, body) {
  const ids = (await listRows(env.DB)).map(r => r.id);
  const i = ids.indexOf(body.id), j = i + (body.dir === -1 ? -1 : 1);
  if (i < 0) return fail(MSG.gone, 404);
  if (j < 0 || j >= ids.length) return json({ ok: true });
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await env.DB.batch(ids.map((id, k) => env.DB.prepare("UPDATE tracks SET pos = ? WHERE id = ?").bind(k + 1, id)));
  return json({ ok: true });
}

export async function trackDelete(env, owner, body, log) {
  const row = await env.DB.prepare("DELETE FROM tracks WHERE id = ? RETURNING id, title, r2_key").bind(Number(body.id) || 0).first();
  if (!row) return fail(MSG.gone, 404);
  if (env.FILES) await env.FILES.delete(row.r2_key);
  await log(env, owner, "track_delete", null, `${row.id} · ${row.title}`, Date.now());
  return json({ ok: true });
}
