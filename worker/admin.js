// =========================================================================
// Bili Acoustic — trang quản lý của chủ trang: /api/admin/*
//
//   GET  /api/admin/me               → { owner, items, methods }
//   GET  /api/admin/customers?q=     → tìm khách theo email hoặc tên (tối đa 50)
//   GET  /api/admin/customer?id=     → một khách: thông tin, sản phẩm (cả đã thu hồi), nhật ký
//   POST /api/admin/grant            → { userId, itemId, method, amount, note } cấp / cấp lại sản phẩm
//   POST /api/admin/revoke           → { purchaseId, reason } thu hồi (giữ dòng làm lịch sử)
//   POST /api/admin/reset-link       → { userId } tạo link đặt lại mật khẩu dùng một lần, 24 giờ
//   GET  /api/admin/bundles          → bộ tài liệu (.zip) đang có trong kho riêng R2, theo sản phẩm
//   POST /api/admin/bundle?item=<id> → thân là file .zip (tên file gốc ở header X-File-Name);
//                                      tải lên hoặc thay bộ tài liệu của sản phẩm đó (worker/files.js)
//   GET  /api/admin/chats?status=    → các cuộc trò chuyện với khách (worker/chat.js)
//   GET  /api/admin/chat?id=&after=  → tin nhắn của một cuộc trò chuyện
//   POST /api/admin/chat-reply       → { id, message } trả lời khách
//   POST /api/admin/chat-close       → { id, closed } đóng / mở lại cuộc trò chuyện
//   POST /api/admin/chat-upload?id=  → gửi ảnh / tệp cho khách (thân yêu cầu là nguyên file)
//   GET  /api/admin/chat-file?id=    → xem / tải ảnh, tệp trong trò chuyện (&dl=1 để tải về)
//   GET  /api/admin/push             → { publicKey, devices } khoá VAPID + số máy của chủ trang đã bật thông báo
//   POST /api/admin/push-subscribe   → { endpoint, keys: { p256dh, auth }, label } bật thông báo cho máy này
//   POST /api/admin/push-unsubscribe → { endpoint } tắt thông báo cho máy này
//   POST /api/admin/push-test        → gửi thông báo thử tới mọi máy của chủ trang (worker/push.js)
//   GET  /api/admin/orders?status=&q= → đơn hàng (mặc định đơn chờ thanh toán), worker/orders.js
//   POST /api/admin/order-paid       → { code, note } đã nhận tiền: cấp mọi sản phẩm trong đơn
//   POST /api/admin/order-cancel     → { code, reason } huỷ đơn
//   GET  /api/admin/tracks, POST /api/admin/track-* → nhạc và video ở sảnh (worker/tracks.js)
//
// Ai được vào: người đang đăng nhập bằng tài khoản có email nằm trong bảng site_owners.
// Không có API nào ghi vào site_owners; chỉ chủ trang tự thêm trong D1 Console của Cloudflare.
// Người khác (khách, khách vãng lai) nhận 404 như thể đường dẫn không tồn tại.
// Chủ trang dùng chung phiên tự gia hạn của worker/auth.js: app trên điện thoại không tự đăng xuất.
// POST phải cùng trang (Origin) và là JSON, như /api/auth/*.
// Không có API nào sửa nội dung trang.
// =========================================================================

import { isAllowedOrigin, readLimited, json } from "./lib.js";
import { ensureSchema } from "./schema.js";
import { sessionInfo, sha256hex, b64url, cleanLine } from "./auth.js";
import { ITEMS, METHODS } from "./catalog.js";
import { listBundles, bundleKey, safeZipName, MAX_BUNDLE_BYTES } from "./files.js";
import { adminChats, adminChat, adminChatReply, adminChatClose, adminChatUpload, adminChatFile } from "./chat.js";
import { getVapid, validEndpoint, pushToOwners } from "./push.js";
import { adminOrders, markPaid, adminCancel } from "./orders.js";
import { adminTracks, trackStart, trackPart, trackFinish, trackCancel, trackRename, trackMove, trackDelete } from "./tracks.js";

const MAX_BODY = 6 * 1024;
const MAX_FINISH = 64 * 1024; // track-finish kèm mã của từng phần file đã tải lên
const RESET_HOURS = 24;

const MSG = {
  notFound: "Không tìm thấy.",
  method: "Phương thức không được hỗ trợ.",
  badOrigin: "Yêu cầu không hợp lệ. Vui lòng tải lại trang rồi thử lại.",
  badType: "Dữ liệu gửi lên không đúng định dạng.",
  tooLarge: "Dữ liệu gửi lên quá dài.",
  noUser: "Không tìm thấy tài khoản khách này.",
  noItem: "Không có sản phẩm này trong danh mục.",
  badMethod: "Vui lòng chọn cách khách có sản phẩm.",
  badAmount: "Số tiền phải là số nguyên từ 0 đến 1.000.000.000.",
  badNote: "Ghi chú tối đa 200 ký tự, không có ký tự lạ.",
  has: "Khách đang có sản phẩm này rồi.",
  noPurchase: "Không tìm thấy dòng sản phẩm này, hoặc đã thu hồi.",
  noBucket: "Kho riêng R2 chưa được gắn vào trang. Xem docs/TAI_KHOAN_KHACH.md, mục Bộ tài liệu tải về.",
  bigFile: "File lớn hơn 95 MB. Cloudflare chỉ nhận tối đa 100 MB mỗi lần tải lên.",
  emptyFile: "File trống hoặc chưa chọn file.",
  notZip: "File này không phải file .zip. Vui lòng chọn đúng file .zip.",
  badSub: "Trình duyệt gửi thông tin thông báo không hợp lệ. Vui lòng tải lại trang rồi bật lại.",
  manySubs: "Đã có 20 máy bật thông báo. Tắt bớt trên máy cũ rồi bật lại.",
};

const ROUTES = { me: "GET", customers: "GET", customer: "GET", bundles: "GET", orders: "GET", grant: "POST", revoke: "POST", "reset-link": "POST", bundle: "POST",
  "order-paid": "POST", "order-cancel": "POST",
  chats: "GET", chat: "GET", "chat-file": "GET", "chat-reply": "POST", "chat-close": "POST", "chat-upload": "POST",
  push: "GET", "push-subscribe": "POST", "push-unsubscribe": "POST", "push-test": "POST",
  tracks: "GET", "track-start": "POST", "track-part": "POST", "track-finish": "POST", "track-cancel": "POST", "track-rename": "POST", "track-move": "POST", "track-delete": "POST" };

export async function handleAdmin(request, env, url, ctx) {
  const route = url.pathname.slice("/api/admin/".length);
  if (!ROUTES[route] || !env.DB) return json({ ok: false, error: MSG.notFound }, 404);
  const allowed = ROUTES[route] === "GET" ? ["GET", "HEAD"] : ["POST"];
  if (!allowed.includes(request.method)) return json({ ok: false, error: MSG.notFound }, 404);

  await ensureSchema(env.DB);
  const owner = await ownerOf(request, env);
  if (!owner) return json({ ok: false, error: MSG.notFound }, 404);

  if (route === "me") return json({
    ok: true,
    owner: { name: owner.name, email: owner.email },
    items: [...ITEMS.values()],
    methods: METHODS,
  });
  if (route === "customers") return customers(env, url);
  if (route === "customer") return customer(env, url);
  if (route === "bundles") return bundles(env);
  if (route === "chats") return adminChats(env, url, owner);
  if (route === "chat") return adminChat(env, url, owner);
  if (route === "chat-file") return adminChatFile(env, url);
  if (route === "push") return pushInfo(env, owner);
  if (route === "orders") return adminOrders(env, url);
  if (route === "tracks") return adminTracks(env);

  if (!isAllowedOrigin(request.headers.get("Origin"), url)) return json({ ok: false, error: MSG.badOrigin }, 403);
  if (route === "bundle") return uploadBundle(request, env, owner, url);
  if (route === "chat-upload") return adminChatUpload(request, env, owner, url, ctx);
  if (route === "track-part") return trackPart(request, env, url);
  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ ok: false, error: MSG.badType }, 415);
  const raw = await readLimited(request, route === "track-finish" ? MAX_FINISH : MAX_BODY);
  if (raw === null) return json({ ok: false, error: MSG.tooLarge }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: MSG.badType }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: MSG.badType }, 400);

  if (route === "grant") return grant(env, owner, body);
  if (route === "revoke") return revoke(env, owner, body);
  if (route === "chat-reply") return adminChatReply(env, owner, body);
  if (route === "chat-close") return adminChatClose(env, owner, body);
  if (route === "push-subscribe") return pushSubscribe(env, owner, body);
  if (route === "push-unsubscribe") return pushUnsubscribe(env, owner, body);
  if (route === "push-test") return pushTest(env, owner, url);
  if (route === "order-paid") return markPaid(env, owner, body, log);
  if (route === "order-cancel") return adminCancel(env, owner, body, log);
  if (route === "track-start") return trackStart(env, body);
  if (route === "track-finish") return trackFinish(env, owner, body, log);
  if (route === "track-cancel") return trackCancel(env, body);
  if (route === "track-rename") return trackRename(env, body);
  if (route === "track-move") return trackMove(env, body);
  if (route === "track-delete") return trackDelete(env, owner, body, log);
  return resetLink(env, owner, body, url);
}

async function ownerOf(request, env) {
  const s = await sessionInfo(request, env);
  if (!s) return null;
  const row = await env.DB.prepare("SELECT email FROM site_owners WHERE email = ?").bind(s.email).first();
  return row ? s : null;
}

/* ---------- đọc ---------- */

async function customers(env, url) {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  const sql = `SELECT u.id, u.name, u.email, u.created_at,
      (SELECT COUNT(*) FROM purchases p WHERE p.user_id = u.id AND p.revoked_at IS NULL) AS active
    FROM users u ${q ? "WHERE instr(lower(u.email), ?1) > 0 OR instr(lower(u.name), ?1) > 0" : ""}
    ORDER BY u.id DESC LIMIT 50`;
  const stmt = env.DB.prepare(sql);
  const { results } = await (q ? stmt.bind(q) : stmt).all();
  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM users").first();
  return json({
    ok: true,
    total: total.n,
    customers: results.map(r => ({ id: r.id, name: r.name, email: r.email, createdAt: r.created_at, active: r.active })),
  });
}

async function customer(env, url) {
  const id = toId(url.searchParams.get("id"));
  const user = id && await env.DB.prepare("SELECT id, name, email, created_at FROM users WHERE id = ?").bind(id).first();
  if (!user) return json({ ok: false, error: MSG.noUser }, 404);
  const [p, l, r] = await env.DB.batch([
    env.DB.prepare(`SELECT id, item_id, item_kind, title, amount, method, note, granted_at, granted_by,
        revoked_at, revoked_by, revoke_reason FROM purchases WHERE user_id = ? ORDER BY granted_at DESC, id DESC`).bind(id),
    env.DB.prepare("SELECT at, owner_email, action, detail FROM admin_log WHERE user_id = ? ORDER BY id DESC LIMIT 30").bind(id),
    env.DB.prepare("SELECT expires_at FROM password_resets WHERE user_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1").bind(id, Date.now()),
  ]);
  return json({
    ok: true,
    customer: { id: user.id, name: user.name, email: user.email, createdAt: user.created_at },
    purchases: p.results.map(x => ({
      id: x.id, itemId: x.item_id, kind: x.item_kind, title: x.title, amount: x.amount, method: x.method,
      note: x.note, grantedAt: x.granted_at, grantedBy: x.granted_by,
      revokedAt: x.revoked_at, revokedBy: x.revoked_by, revokeReason: x.revoke_reason,
    })),
    log: l.results.map(x => ({ at: x.at, by: x.owner_email, action: x.action, detail: x.detail })),
    resetLinkUntil: r.results[0] ? r.results[0].expires_at : null,
  });
}

/* ---------- ghi ---------- */

async function grant(env, owner, body) {
  const userId = toId(body.userId);
  const user = userId && await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
  if (!user) return json({ ok: false, error: MSG.noUser }, 404);
  const item = typeof body.itemId === "string" ? ITEMS.get(body.itemId) : null;
  if (!item) return json({ ok: false, error: MSG.noItem }, 400);
  const method = typeof body.method === "string" && Object.hasOwn(METHODS, body.method) ? body.method : null;
  if (!method) return json({ ok: false, error: MSG.badMethod }, 400);
  let amount = null;
  if (body.amount !== undefined && body.amount !== null && body.amount !== "") {
    amount = Number(body.amount);
    if (!Number.isInteger(amount) || amount < 0 || amount > 1e9) return json({ ok: false, error: MSG.badAmount }, 400);
  }
  const note = cleanLine(body.note);
  if (note === null || [...note].length > 200) return json({ ok: false, error: MSG.badNote }, 400);

  const now = Date.now();
  try {
    const r = await env.DB.prepare(
      `INSERT INTO purchases (user_id, item_id, item_kind, title, amount, method, note, granted_at, granted_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`
    ).bind(userId, item.id, item.kind, item.title, amount, method, note, now, owner.email).first();
    await log(env, owner, "grant", userId, `${item.id} · ${item.title} · ${METHODS[method]}${amount !== null ? ` · ${amount}₫` : ""}${note ? ` · ${note}` : ""}`, now);
    return json({ ok: true, purchaseId: r.id }, 201);
  } catch (err) {
    if (String(err && err.message).includes("UNIQUE")) return json({ ok: false, error: MSG.has }, 409);
    throw err;
  }
}

async function revoke(env, owner, body) {
  const id = toId(body.purchaseId);
  const reason = cleanLine(body.reason);
  if (reason === null || [...reason].length > 200) return json({ ok: false, error: MSG.badNote }, 400);
  const row = id && await env.DB.prepare("SELECT user_id, item_id, title FROM purchases WHERE id = ? AND revoked_at IS NULL").bind(id).first();
  if (!row) return json({ ok: false, error: MSG.noPurchase }, 404);
  const now = Date.now();
  await env.DB.prepare("UPDATE purchases SET revoked_at = ?, revoked_by = ?, revoke_reason = ? WHERE id = ? AND revoked_at IS NULL")
    .bind(now, owner.email, reason, id).run();
  await log(env, owner, "revoke", row.user_id, `${row.item_id} · ${row.title}${reason ? ` · ${reason}` : ""}`, now);
  return json({ ok: true });
}

async function resetLink(env, owner, body, url) {
  const userId = toId(body.userId);
  const user = userId && await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first();
  if (!user) return json({ ok: false, error: MSG.noUser }, 404);
  const now = Date.now();
  const expires = now + RESET_HOURS * 3600 * 1000;
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM password_resets WHERE user_id = ? OR expires_at <= ?").bind(userId, now),
    env.DB.prepare("INSERT INTO password_resets (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256hex(token), userId, now, expires),
  ]);
  await log(env, owner, "reset_link", userId, `hết hạn sau ${RESET_HOURS} giờ`, now);
  // Mã nằm sau dấu #, trình duyệt không gửi phần này lên máy chủ hay ghi vào nhật ký truy cập.
  return json({ ok: true, link: `${url.origin}/#dat-lai-mat-khau=${token}`, expiresAt: expires });
}

/* ---------- bộ tài liệu tải về (kho riêng R2) ---------- */

async function bundles(env) {
  const files = await listBundles(env);
  return json({
    ok: true,
    enabled: Boolean(env.FILES),
    maxBytes: MAX_BUNDLE_BYTES,
    items: [...ITEMS.values()].map(i => ({ id: i.id, kind: i.kind, title: i.title, file: files.get(i.id) || null })),
  });
}

async function uploadBundle(request, env, owner, url) {
  if (!env.FILES) return json({ ok: false, error: MSG.noBucket }, 503);
  const item = ITEMS.get(url.searchParams.get("item") || "");
  if (!item) return json({ ok: false, error: MSG.noItem }, 400);
  const size = Number(request.headers.get("Content-Length"));
  if (!request.body || !Number.isFinite(size) || size <= 0) return json({ ok: false, error: MSG.emptyFile }, 400);
  if (size > MAX_BUNDLE_BYTES) return json({ ok: false, error: MSG.bigFile }, 413);

  const name = safeZipName(request.headers.get("X-File-Name"), `Bili_${item.id}.zip`);
  const now = Date.now();
  // Ghi vào khoá tạm trước, kiểm đúng là file zip rồi mới thay file đang bán, để file cũ không mất nếu tải lên lỗi.
  const tmp = `uploads/${item.id}-${now}.zip`;
  await env.FILES.put(tmp, request.body, {
    httpMetadata: { contentType: "application/zip" },
    customMetadata: { name, uploadedBy: owner.email, uploadedAt: String(now) },
  });
  try {
    const head = await env.FILES.get(tmp, { range: { offset: 0, length: 4 } });
    const sig = head ? new Uint8Array(await head.arrayBuffer()) : new Uint8Array();
    if (!(sig[0] === 0x50 && sig[1] === 0x4b && sig[2] === 0x03 && sig[3] === 0x04)) return json({ ok: false, error: MSG.notZip }, 400);
    const obj = await env.FILES.get(tmp);
    await env.FILES.put(bundleKey(item.id), obj.body, {
      httpMetadata: { contentType: "application/zip" },
      customMetadata: { name, uploadedBy: owner.email, uploadedAt: String(now) },
    });
  } finally {
    await env.FILES.delete(tmp);
  }
  await log(env, owner, "bundle_upload", null, `${item.id} · ${item.title} · ${name} · ${size} byte`, now);
  return json({ ok: true, file: { name, size, uploadedAt: now } }, 201);
}

/* ---------- thông báo đẩy tới app Bili_Acoustics ---------- */

async function pushInfo(env, owner) {
  const vapid = await getVapid(env);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_email = ?").bind(owner.email).first();
  return json({ ok: true, publicKey: vapid.publicKey, devices: n.n });
}

const KEY_RE = /^[A-Za-z0-9_-]{16,200}$/;

async function pushSubscribe(env, owner, body) {
  const keys = body.keys && typeof body.keys === "object" ? body.keys : {};
  if (!validEndpoint(body.endpoint) || !KEY_RE.test(keys.p256dh || "") || !KEY_RE.test(keys.auth || "")) {
    return json({ ok: false, error: MSG.badSub }, 400);
  }
  const label = cleanLine(body.label);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE owner_email = ? AND endpoint <> ?").bind(owner.email, body.endpoint).first();
  if (n.n >= 20) return json({ ok: false, error: MSG.manySubs }, 409);
  const now = Date.now();
  await env.DB.prepare(`INSERT INTO push_subscriptions (owner_email, endpoint, p256dh, auth, label, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT(endpoint) DO UPDATE SET owner_email = ?1, p256dh = ?3, auth = ?4, label = ?5, fail_count = 0`)
    .bind(owner.email, body.endpoint, keys.p256dh, keys.auth, label === null ? "" : label.slice(0, 80), now).run();
  await log(env, owner, "push_on", null, label ? label.slice(0, 80) : "", now);
  return json({ ok: true }, 201);
}

async function pushUnsubscribe(env, owner, body) {
  if (typeof body.endpoint !== "string") return json({ ok: false, error: MSG.badSub }, 400);
  const r = await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ? AND owner_email = ?").bind(body.endpoint, owner.email).run();
  if (r.meta && r.meta.changes) await log(env, owner, "push_off", null, "", Date.now());
  return json({ ok: true });
}

async function pushTest(env, owner, url) {
  const r = await pushToOwners(env, url, {
    title: "Bili_Acoustics",
    body: "Thông báo thử: điện thoại này sẽ báo khi khách nhắn trong khung trò chuyện.",
    tag: "thu",
    url: "/quan-ly/#tro-chuyen",
  }, { email: owner.email });
  return json({ ok: true, devices: r.devices, sent: r.sent });
}

/* ---------- tiện ích ---------- */

function toId(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,12}$/.test(v) ? Number(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function log(env, owner, action, userId, detail, at) {
  await env.DB.prepare("INSERT INTO admin_log (at, owner_email, action, user_id, detail) VALUES (?, ?, ?, ?, ?)")
    .bind(at, owner.email, action, userId, detail.slice(0, 500)).run();
}
