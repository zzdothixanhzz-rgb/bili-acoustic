// =========================================================================
// Bili Acoustic — trò chuyện trực tiếp trong khung "Cần tư vấn trực tiếp?"
//
// Phía khách: /api/chat/*
//   GET  /api/chat/state?after=<id>&read=1 → { user, conversation, messages, ownerOnline, unread }
//   POST /api/chat/start  → { name, contact, message, website(honeypot) } mở cuộc trò chuyện, trả về token
//   POST /api/chat/send   → { message } nhắn tiếp (cuộc đã đóng thì mở lại)
//   POST /api/chat/upload → thân yêu cầu là nguyên file ảnh / tệp, tên ở header X-File-Name
//   GET  /api/chat/file?id=&dl=1 → tải ảnh / tệp trong cuộc trò chuyện của chính khách đó
// Khách nhận ra cuộc trò chuyện của mình bằng header X-Chat-Token (mã ngẫu nhiên 32 byte,
// trình duyệt giữ trong localStorage; CSDL chỉ lưu SHA-256). Khách đã đăng nhập thì cuộc trò
// chuyện còn gắn với tài khoản, nên mở trên máy khác vẫn thấy.
//
// Phía chủ trang (gọi từ worker/admin.js, đã kiểm quyền chủ trang ở đó):
//   GET  /api/admin/chats?status=open|closed → danh sách cuộc trò chuyện + số tin chưa đọc
//   GET  /api/admin/chat?id=&after=         → tin nhắn của một cuộc, đánh dấu đã đọc
//   POST /api/admin/chat-reply              → { id, message } trả lời khách
//   POST /api/admin/chat-close              → { id, closed } đóng / mở lại
//   POST /api/admin/chat-upload?id=         → gửi ảnh / tệp cho khách (thân yêu cầu là nguyên file)
//   GET  /api/admin/chat-file?id=&dl=1      → xem / tải ảnh, tệp của bất kỳ cuộc trò chuyện nào
// Ảnh và tệp: worker/chatfiles.js (kho riêng R2, giới hạn loại tệp, 90 MB mỗi tệp, tự xoá sau 24 giờ).
//
// Báo cho chủ trang: email qua Resend tới CONTACT_TO_EMAIL khi khách mở cuộc trò chuyện mới,
// hoặc nhắn lại sau khi đã yên 15 phút (không gửi dồn từng tin). Thiếu secret thì bỏ qua.
// Thêm thông báo đẩy tới app Bili_Acoustics trên điện thoại chủ trang cho MỖI tin của khách
// (worker/push.js); các tin cùng một cuộc trò chuyện gộp thành một thông báo trên máy.
// Chống spam: honeypot + giới hạn số lần theo IP và theo cuộc trò chuyện (bảng auth_limits).
// Nội dung tin nhắn luôn hiển thị bằng textContent ở trình duyệt, không chèn HTML.
// =========================================================================

import { isAllowedOrigin, readLimited, json } from "./lib.js";
import { ensureSchema } from "./schema.js";
import { sessionInfo, sha256hex, b64url, cleanLine, underLimit, hit } from "./auth.js";
import { pushChatMessage } from "./push.js";
import { storeChatFile, insertFileMessage, publicFile, serveChatFile, fileRow, purgeExpiredChatFiles } from "./chatfiles.js";

const MAX_BODY = 6 * 1024;
const MAX_MSG = 1000;
const PAGE = 200;
const ONLINE_MS = 2 * 60 * 1000;
const NOTIFY_GAP_MS = 15 * 60 * 1000;
const FROM_ADDRESS = "Bili Acoustic <onboarding@resend.dev>";

// [số lần, cửa sổ giây]
const LIMITS = {
  startIp: [6, 60 * 60],
  msgIp: [60, 10 * 60],
  msgConv: [25, 5 * 60],
  fileIp: [40, 60 * 60],
  fileConv: [20, 60 * 60],
};

const MSG = {
  off: "Khung trò chuyện đang được thiết lập. Bạn vui lòng nhắn Zalo hoặc email.",
  notFound: "Không tìm thấy.",
  method: "Phương thức không được hỗ trợ.",
  badOrigin: "Yêu cầu không hợp lệ. Vui lòng tải lại trang rồi thử lại.",
  badType: "Dữ liệu gửi lên không đúng định dạng.",
  tooLarge: "Tin nhắn quá dài.",
  name: "Vui lòng nhập tên của bạn (tối đa 80 ký tự).",
  contact: "Số điện thoại / email tối đa 120 ký tự, không có ký tự lạ.",
  empty: "Bạn chưa nhập tin nhắn.",
  long: `Tin nhắn tối đa ${MAX_MSG} ký tự. Bạn có thể tách thành nhiều tin.`,
  ctrl: "Tin nhắn chứa ký tự không hợp lệ.",
  noConv: "Chưa có cuộc trò chuyện. Bạn hãy bắt đầu lại.",
  slowStart: "Bạn đã mở quá nhiều cuộc trò chuyện. Vui lòng thử lại sau hoặc nhắn Zalo.",
  slowMsg: "Bạn nhắn hơi nhanh. Vui lòng chờ vài phút rồi gửi tiếp.",
  noChat: "Không tìm thấy cuộc trò chuyện này.",
  slowFile: "Bạn đã gửi nhiều tệp trong một giờ. Vui lòng chờ một lúc rồi gửi tiếp, hoặc gửi qua email.",
};

const CTRL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/* ====================== phía khách ====================== */

export async function handleChat(request, env, url, ctx) {
  const route = url.pathname.slice("/api/chat/".length);
  const routes = { state: "GET", file: "GET", start: "POST", send: "POST", upload: "POST" };
  if (!routes[route]) return json({ ok: false, error: MSG.notFound }, 404);
  const allowed = routes[route] === "GET" ? ["GET", "HEAD"] : ["POST"];
  if (!allowed.includes(request.method)) return json({ ok: false, error: MSG.method }, 405, { Allow: allowed.join(", ") });

  if (!env.DB) {
    if (route === "state") return json({ ok: true, enabled: false });
    return json({ ok: false, error: MSG.off }, 503);
  }
  await ensureSchema(env.DB);
  const now = Date.now();
  const user = await sessionInfo(request, env);
  const conv = await findConversation(request, env, user);

  if (route === "state") return state(env, url, user, conv, now);
  if (route === "file") return customerFile(env, url, conv);

  if (!isAllowedOrigin(request.headers.get("Origin"), url)) return json({ ok: false, error: MSG.badOrigin }, 403);
  if (route === "upload") return upload(request, env, conv, now, ctx, url);
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ ok: false, error: MSG.badType }, 415);
  const raw = await readLimited(request, MAX_BODY);
  if (raw === null) return json({ ok: false, error: MSG.tooLarge }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: MSG.badType }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: MSG.badType }, 400);

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (route === "start") return start(env, body, user, conv, ip, now, ctx, url);
  return send(env, body, conv, ip, now, ctx, url);
}

async function findConversation(request, env, user) {
  const token = request.headers.get("X-Chat-Token") || "";
  if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
    const row = await env.DB.prepare("SELECT * FROM chat_conversations WHERE token_hash = ?").bind(await sha256hex(token)).first();
    if (row) {
      // Khách vãng lai đăng nhập sau đó: gắn cuộc trò chuyện vào tài khoản.
      if (user && row.user_id === null) {
        await env.DB.prepare("UPDATE chat_conversations SET user_id = ? WHERE id = ? AND user_id IS NULL").bind(user.userId, row.id).run();
        row.user_id = user.userId;
      }
      if (row.user_id === null || (user && row.user_id === user.userId)) return row;
      // Mã của một tài khoản khác: không cho xem (máy dùng chung).
    }
  }
  if (user) {
    return await env.DB.prepare("SELECT * FROM chat_conversations WHERE user_id = ? ORDER BY last_at DESC LIMIT 1").bind(user.userId).first();
  }
  return null;
}

async function state(env, url, user, conv, now) {
  const seen = await env.DB.prepare("SELECT MAX(at) AS at FROM chat_owner_seen").first();
  const ownerOnline = Boolean(seen && seen.at && now - seen.at < ONLINE_MS);
  const out = {
    ok: true, enabled: true, ownerOnline,
    user: user ? { name: user.name, email: user.email } : null,
    conversation: null, messages: [], unread: 0,
  };
  if (!conv) return json(out);

  const after = toId(url.searchParams.get("after")) || 0;
  const msgs = await listMessages(env, conv.id, after);
  out.conversation = { id: conv.id, name: conv.name, closed: conv.closed_at !== null };
  out.messages = msgs;
  const last = await env.DB.prepare("SELECT MAX(id) AS id FROM chat_messages WHERE conv_id = ? AND sender = 'owner'").bind(conv.id).first();
  const lastOwner = last && last.id ? last.id : 0;
  if (url.searchParams.get("read") === "1" && lastOwner > conv.customer_read_id) {
    await env.DB.prepare("UPDATE chat_conversations SET customer_read_id = ? WHERE id = ?").bind(lastOwner, conv.id).run();
  } else if (lastOwner > conv.customer_read_id) {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM chat_messages WHERE conv_id = ? AND sender = 'owner' AND id > ?")
      .bind(conv.id, conv.customer_read_id).first();
    out.unread = n.n;
  }
  return json(out);
}

async function start(env, body, user, conv, ip, now, ctx, url) {
  if (typeof body.website === "string" && body.website.trim() !== "") return json({ ok: false, error: MSG.badType }, 400);
  const message = cleanMessage(body.message);
  if (message.error) return json({ ok: false, error: message.error }, 400);

  // Đã có cuộc trò chuyện (ví dụ khách đăng nhập trên máy khác): nhắn tiếp vào đó.
  if (conv) return send(env, body, conv, ip, now, ctx, url);

  const name = cleanLine(body.name);
  if (name === null || !name || [...name].length > 80) return json({ ok: false, error: MSG.name }, 400);
  const contact = cleanLine(body.contact);
  if (contact === null || [...contact].length > 120) return json({ ok: false, error: MSG.contact }, 400);

  if (!(await underLimit(env.DB, `chat:start:${ip}`, LIMITS.startIp, now))) return json({ ok: false, error: MSG.slowStart }, 429);
  if (!(await underLimit(env.DB, `chat:msg:ip:${ip}`, LIMITS.msgIp, now))) return json({ ok: false, error: MSG.slowMsg }, 429);
  await hit(env.DB, `chat:start:${ip}`, LIMITS.startIp, now);
  await hit(env.DB, `chat:msg:ip:${ip}`, LIMITS.msgIp, now);

  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const row = await env.DB.prepare(
    `INSERT INTO chat_conversations (token_hash, user_id, name, contact, created_at, last_at, last_from, notified_at)
     VALUES (?, ?, ?, ?, ?, ?, 'customer', ?) RETURNING *`
  ).bind(await sha256hex(token), user ? user.userId : null, name, contact, now, now, now).first();
  const msg = await env.DB.prepare("INSERT INTO chat_messages (conv_id, sender, body, at) VALUES (?, 'customer', ?, ?) RETURNING id, at")
    .bind(row.id, message.value, now).first();

  notifyOwner(env, ctx, url, row, message.value, true);
  pushChatMessage(env, ctx, url, row, message.value, true);
  return json({
    ok: true, token,
    conversation: { id: row.id, name: row.name, closed: false },
    messages: [{ id: msg.id, from: "customer", body: message.value, at: msg.at }],
  }, 201);
}

async function send(env, body, conv, ip, now, ctx, url) {
  if (!conv) return json({ ok: false, error: MSG.noConv }, 404);
  const message = cleanMessage(body.message);
  if (message.error) return json({ ok: false, error: message.error }, 400);

  const convKey = `chat:msg:conv:${conv.id}`;
  if (!(await underLimit(env.DB, `chat:msg:ip:${ip}`, LIMITS.msgIp, now)) || !(await underLimit(env.DB, convKey, LIMITS.msgConv, now))) {
    return json({ ok: false, error: MSG.slowMsg }, 429);
  }
  await hit(env.DB, `chat:msg:ip:${ip}`, LIMITS.msgIp, now);
  await hit(env.DB, convKey, LIMITS.msgConv, now);

  const notify = !conv.notified_at || now - conv.notified_at > NOTIFY_GAP_MS;
  const [ins] = await env.DB.batch([
    env.DB.prepare("INSERT INTO chat_messages (conv_id, sender, body, at) VALUES (?, 'customer', ?, ?) RETURNING id, at").bind(conv.id, message.value, now),
    env.DB.prepare(`UPDATE chat_conversations SET last_at = ?1, last_from = 'customer', closed_at = NULL,
      notified_at = CASE WHEN ?2 = 1 THEN ?1 ELSE notified_at END WHERE id = ?3`).bind(now, notify ? 1 : 0, conv.id),
  ]);
  if (notify) notifyOwner(env, ctx, url, conv, message.value, false);
  pushChatMessage(env, ctx, url, conv, message.value, false);
  const m = ins.results[0];
  return json({
    ok: true,
    conversation: { id: conv.id, name: conv.name, closed: false },
    message: { id: m.id, from: "customer", body: message.value, at: m.at },
  }, 201);
}

async function upload(request, env, conv, now, ctx, url) {
  if (!conv) return json({ ok: false, error: MSG.noConv }, 404);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const ipKey = `chat:file:ip:${ip}`, convKey = `chat:file:conv:${conv.id}`;
  if (!(await underLimit(env.DB, ipKey, LIMITS.fileIp, now)) || !(await underLimit(env.DB, convKey, LIMITS.fileConv, now))) {
    return json({ ok: false, error: MSG.slowFile }, 429);
  }
  const stored = await storeChatFile(request, env, conv.id);
  if (stored.error) return json({ ok: false, error: stored.error }, stored.status);
  await hit(env.DB, ipKey, LIMITS.fileIp, now);
  await hit(env.DB, convKey, LIMITS.fileConv, now);

  const notify = !conv.notified_at || now - conv.notified_at > NOTIFY_GAP_MS;
  let out;
  try {
    out = await insertFileMessage(env, conv.id, "customer", stored.file, now, [
      env.DB.prepare(`UPDATE chat_conversations SET last_at = ?1, last_from = 'customer', closed_at = NULL,
        notified_at = CASE WHEN ?2 = 1 THEN ?1 ELSE notified_at END WHERE id = ?3`).bind(now, notify ? 1 : 0, conv.id),
    ]);
  } catch (err) {
    await env.FILES.delete(stored.file.key).catch(() => {});
    throw err;
  }
  if (notify) notifyOwner(env, ctx, url, conv, out.body, false);
  pushChatMessage(env, ctx, url, conv, out.body, false);
  ctx.waitUntil(purgeExpiredChatFiles(env, now).catch(() => {}));
  return json({ ok: true, conversation: { id: conv.id, name: conv.name, closed: false }, message: out.message }, 201);
}

async function customerFile(env, url, conv) {
  const id = toId(url.searchParams.get("id"));
  const row = id && conv && await fileRow(env, id);
  if (!row || row.conv_id !== conv.id) return json({ ok: false, error: MSG.notFound }, 404);
  return serveChatFile(env, row, url.searchParams.get("dl") === "1", "private, no-store");
}

/* ====================== phía chủ trang ====================== */

export async function ownerSeen(env, owner, now = Date.now()) {
  // Chỉ ghi khi lần trước đã cũ hơn 1 phút, để chủ trang mở trang lâu cũng không ghi liên tục.
  await env.DB.prepare(`INSERT INTO chat_owner_seen (email, at) VALUES (?1, ?2)
    ON CONFLICT(email) DO UPDATE SET at = ?2 WHERE at < ?3`).bind(owner.email, now, now - 60000).run();
}

export async function adminChats(env, url, owner) {
  await ownerSeen(env, owner);
  const status = url.searchParams.get("status") === "closed" ? "closed" : "open";
  const { results } = await env.DB.prepare(`SELECT c.id, c.name, c.contact, c.created_at, c.last_at, c.last_from, c.closed_at,
      u.email AS user_email,
      (SELECT COUNT(*) FROM chat_messages m WHERE m.conv_id = c.id AND m.sender = 'customer' AND m.id > c.owner_read_id) AS unread,
      (SELECT body FROM chat_messages m WHERE m.conv_id = c.id ORDER BY m.id DESC LIMIT 1) AS preview
    FROM chat_conversations c LEFT JOIN users u ON u.id = c.user_id
    WHERE c.closed_at IS ${status === "open" ? "" : "NOT "}NULL
    ORDER BY c.last_at DESC LIMIT 100`).all();
  const totals = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM chat_conversations WHERE closed_at IS NULL) AS open,
      (SELECT COUNT(*) FROM chat_conversations WHERE closed_at IS NOT NULL) AS closed,
      (SELECT COUNT(*) FROM chat_messages m JOIN chat_conversations c ON c.id = m.conv_id
         WHERE m.sender = 'customer' AND m.id > c.owner_read_id) AS unread`).first();
  return json({
    ok: true, status, totals,
    chats: results.map(r => ({
      id: r.id, name: r.name, contact: r.contact, accountEmail: r.user_email || null,
      createdAt: r.created_at, lastAt: r.last_at, lastFrom: r.last_from, closed: r.closed_at !== null,
      unread: r.unread, preview: (r.preview || "").slice(0, 140),
    })),
  });
}

export async function adminChat(env, url, owner) {
  await ownerSeen(env, owner);
  const id = toId(url.searchParams.get("id"));
  const c = id && await env.DB.prepare(`SELECT c.*, u.email AS user_email, u.name AS user_name FROM chat_conversations c
    LEFT JOIN users u ON u.id = c.user_id WHERE c.id = ?`).bind(id).first();
  if (!c) return json({ ok: false, error: MSG.noChat }, 404);
  const after = toId(url.searchParams.get("after")) || 0;
  const messages = await listMessages(env, id, after);
  const maxId = messages.length ? messages[messages.length - 1].id : 0;
  if (maxId > c.owner_read_id) {
    await env.DB.prepare("UPDATE chat_conversations SET owner_read_id = ? WHERE id = ? AND owner_read_id < ?").bind(maxId, id, maxId).run();
  }
  return json({
    ok: true,
    chat: {
      id: c.id, name: c.name, contact: c.contact, createdAt: c.created_at, lastAt: c.last_at,
      closed: c.closed_at !== null, customerReadId: c.customer_read_id,
      account: c.user_id ? { id: c.user_id, email: c.user_email, name: c.user_name } : null,
    },
    messages,
  });
}

export async function adminChatReply(env, owner, body) {
  const id = toId(body.id);
  const c = id && await env.DB.prepare("SELECT id FROM chat_conversations WHERE id = ?").bind(id).first();
  if (!c) return json({ ok: false, error: MSG.noChat }, 404);
  const message = cleanMessage(body.message);
  if (message.error) return json({ ok: false, error: message.error }, 400);
  const now = Date.now();
  const [ins] = await env.DB.batch([
    env.DB.prepare("INSERT INTO chat_messages (conv_id, sender, body, at) VALUES (?, 'owner', ?, ?) RETURNING id, at").bind(id, message.value, now),
    env.DB.prepare(`UPDATE chat_conversations SET last_at = ?1, last_from = 'owner', closed_at = NULL,
      owner_read_id = (SELECT MAX(id) FROM chat_messages WHERE conv_id = ?2) WHERE id = ?2`).bind(now, id),
  ]);
  await ownerSeen(env, owner, now);
  const m = ins.results[0];
  return json({ ok: true, message: { id: m.id, from: "owner", body: message.value, at: m.at } }, 201);
}

export async function adminChatUpload(request, env, owner, url, ctx) {
  const id = toId(url.searchParams.get("id"));
  const c = id && await env.DB.prepare("SELECT id FROM chat_conversations WHERE id = ?").bind(id).first();
  if (!c) return json({ ok: false, error: MSG.noChat }, 404);
  const stored = await storeChatFile(request, env, id);
  if (stored.error) return json({ ok: false, error: stored.error }, stored.status);
  const now = Date.now();
  let out;
  try {
    out = await insertFileMessage(env, id, "owner", stored.file, now, [
      env.DB.prepare(`UPDATE chat_conversations SET last_at = ?1, last_from = 'owner', closed_at = NULL,
        owner_read_id = (SELECT MAX(id) FROM chat_messages WHERE conv_id = ?2) WHERE id = ?2`).bind(now, id),
    ]);
  } catch (err) {
    await env.FILES.delete(stored.file.key).catch(() => {});
    throw err;
  }
  await ownerSeen(env, owner, now);
  if (ctx) ctx.waitUntil(purgeExpiredChatFiles(env, now).catch(() => {}));
  return json({ ok: true, message: out.message }, 201);
}

export async function adminChatFile(env, url) {
  const id = toId(url.searchParams.get("id"));
  const row = id && await fileRow(env, id);
  if (!row) return json({ ok: false, error: MSG.notFound }, 404);
  return serveChatFile(env, row, url.searchParams.get("dl") === "1", "private, max-age=86400");
}

export async function adminChatClose(env, owner, body) {
  const id = toId(body.id);
  const c = id && await env.DB.prepare("SELECT id FROM chat_conversations WHERE id = ?").bind(id).first();
  if (!c) return json({ ok: false, error: MSG.noChat }, 404);
  const closed = body.closed !== false;
  await env.DB.prepare("UPDATE chat_conversations SET closed_at = ? WHERE id = ?").bind(closed ? Date.now() : null, id).run();
  return json({ ok: true, closed });
}

/* ====================== tiện ích ====================== */

async function listMessages(env, convId, after) {
  // Lần đầu: 200 tin gần nhất. Các lần sau: chỉ tin mới hơn `after`.
  // Tin có ảnh / tệp kèm thông tin file (bảng chat_files).
  const cols = `m.id, m.sender, m.body, m.at, f.id AS fid, f.name AS fname, f.size AS fsize, f.kind AS fkind, f.at AS fat, f.r2_key AS fkey
    FROM chat_messages m LEFT JOIN chat_files f ON f.message_id = m.id WHERE m.conv_id = ?`;
  const { results } = after
    ? await env.DB.prepare(`SELECT ${cols} AND m.id > ? ORDER BY m.id LIMIT ?`).bind(convId, after, PAGE).all()
    : await env.DB.prepare(`SELECT * FROM (SELECT ${cols} ORDER BY m.id DESC LIMIT ?) ORDER BY id`).bind(convId, PAGE).all();
  const now = Date.now();
  return results.map(r => ({ id: r.id, from: r.sender, body: r.body, at: r.at, file: publicFile(r, now) }));
}

function cleanMessage(v) {
  if (typeof v !== "string") return { error: MSG.empty };
  const s = v.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim();
  if (!s) return { error: MSG.empty };
  if ([...s].length > MAX_MSG) return { error: MSG.long };
  if (CTRL_TEXT.test(s)) return { error: MSG.ctrl };
  return { value: s };
}

function toId(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,12}$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const escapeHtml = s => String(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function notifyOwner(env, ctx, url, conv, text, isNew) {
  if (!env.RESEND_API_KEY || !env.CONTACT_TO_EMAIL) return;
  const link = `${url.origin}/quan-ly/#tro-chuyen-${conv.id}`;
  const who = `${conv.name}${conv.contact ? ` (${conv.contact})` : ""}`;
  const subject = `[Bili Acoustic] ${isNew ? "Khách mới nhắn" : "Khách nhắn tiếp"}: ${conv.name}`.replace(/[\r\n]+/g, " ");
  const intro = isNew ? "Có khách vừa mở cuộc trò chuyện trên trang Bili Acoustic." : "Khách vừa nhắn tiếp trong cuộc trò chuyện trên trang Bili Acoustic.";
  const payload = {
    from: FROM_ADDRESS, to: [env.CONTACT_TO_EMAIL], subject,
    text: `${intro}\n\nKhách: ${who}\n\n${text}\n\nTrả lời tại: ${link}`,
    html: `<!doctype html><html lang="vi"><body style="margin:0;padding:24px;background:#f6f1e6;font-family:Arial,Helvetica,sans-serif;color:#1b1710">
<div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e6dcc6">
<div style="padding:18px 20px;background:#0b0a09;color:#e6cf9c;font-size:18px;letter-spacing:.08em">BILI ACOUSTIC · Tin nhắn trò chuyện</div>
<div style="padding:16px 20px;font-size:14px;line-height:1.6">
<p style="margin:0 0 10px">${escapeHtml(intro)}</p>
<p style="margin:0 0 10px;color:#6e6758">Khách: ${escapeHtml(who)}</p>
<div style="white-space:pre-wrap;padding:12px 14px;background:#f6f1e6;border:1px solid #e6dcc6">${escapeHtml(text)}</div>
<p style="margin:16px 0 0"><a href="${escapeHtml(link)}" style="color:#8a6a2c">Mở trang quản lý để trả lời</a></p>
</div></div></body></html>`,
  };
  const job = fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  }).then(r => { if (!r.ok) console.error("chat_notify_http", r.status); })
    .catch(err => console.error("chat_notify_fetch", err && err.name));
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
}
