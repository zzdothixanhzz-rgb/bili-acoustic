// =========================================================================
// Bili Acoustic — tài khoản khách: /api/auth/*
//
//   GET  /api/auth/me       → { user: {name, email, createdAt} | null, captchaSiteKey }
//   POST /api/auth/signup   → { name, email, password, turnstileToken, website(honeypot) }
//   POST /api/auth/login    → { email, password }
//   POST /api/auth/logout
//   GET  /api/auth/purchases → { items: [{itemId, kind, title, grantedAt}] } sản phẩm khách đang có
//   POST /api/auth/reset     → { token, password } đặt mật khẩu mới bằng link chủ trang gửi
//   GET  /api/auth/download?item=<id> → tải bộ tài liệu (.zip) của sản phẩm khách đang có
//        (kho riêng R2, xem worker/files.js). Kiểm phiên và quyền ở MỖI lần tải.
//   GET  /api/auth/read?item=<id>&file=<n> → file PDF thứ n trong bộ .zip, để đọc trọn trên web
//        (worker/zip.js, src/reader.js). Kiểm phiên và quyền như khi tải.
//   POST /api/auth/order, GET /api/auth/orders, POST /api/auth/order-cancel
//        → đơn hàng và thanh toán chuyển khoản của khách (worker/orders.js)
//
// Tài khoản khách CHỈ để khách đăng nhập. Không có quyền quản trị, không có API nào
// cho phép sửa nội dung trang. Nội dung trang chỉ thay đổi qua GitHub của chủ dự án.
//
// Lưu trữ: Cloudflare D1, binding "DB" (khai trong wrangler.jsonc). Bảng tự tạo ở lần gọi đầu.
// Mật khẩu: PBKDF2-SHA256, 100.000 vòng, muối ngẫu nhiên 16 byte. Không lưu mật khẩu gốc.
// Phiên: token ngẫu nhiên 32 byte trong cookie HttpOnly + Secure + SameSite=Lax;
//        CSDL chỉ lưu SHA-256 của token. Phiên tự gia hạn: còn dùng trong SESSION_DAYS ngày
//        thì không bị đăng xuất (hạn trong CSDL lùi lại tối đa mỗi ngày một lần); cookie để
//        COOKIE_DAYS ngày, còn hạn thật do CSDL quyết định. Đăng xuất xoá dòng phiên và cookie.
// Chống dò mật khẩu: giới hạn số lần sai theo IP và theo email; đăng ký có Turnstile
//        (khi đã cấu hình TURNSTILE_SECRET_KEY) và giới hạn theo IP.
// Chống CSRF: POST phải có Origin cùng trang + Content-Type application/json.
// =========================================================================

import { isAllowedOrigin, readLimited, json, verifyTurnstile } from "./lib.js";
import { ensureSchema } from "./schema.js";
import { listBundles, bundleKey, attachment } from "./files.js";
import { listPdfs, openPdf, pdfTitle } from "./zip.js";
import { createOrder, myOrders, cancelMyOrder } from "./orders.js";

const MAX_BODY = 4 * 1024;
const COOKIE = "__Host-bili_sid";
const SESSION_DAYS = 90;          // bỏ không dùng quá ngần này ngày thì phải đăng nhập lại
const SESSION_MS = SESSION_DAYS * 86400 * 1000;
const RENEW_EVERY_MS = 86400 * 1000; // gia hạn phiên trong CSDL tối đa mỗi ngày một lần
const COOKIE_DAYS = 400;          // Chrome không giữ cookie lâu hơn 400 ngày
const MAX_SESSIONS_PER_USER = 10; // quá số này thì bỏ phiên lâu không dùng nhất
const PBKDF2_ITER = 100000; // mức tối đa Workers cho phép
const MIN_PASS = 8, MAX_PASS = 128;

// [số lần, cửa sổ giây]
const LIMITS = {
  loginIp: [30, 15 * 60],
  loginEmail: [8, 15 * 60],
  signupIp: [5, 60 * 60],
  resetIp: [10, 15 * 60],
};

const MSG = {
  off: "Chức năng tài khoản đang được thiết lập. Bạn vui lòng quay lại sau.",
  badOrigin: "Yêu cầu không hợp lệ. Vui lòng tải lại trang rồi thử lại.",
  badType: "Dữ liệu gửi lên không đúng định dạng.",
  tooLarge: "Dữ liệu gửi lên quá dài.",
  method: "Phương thức không được hỗ trợ.",
  notFound: "Không tìm thấy.",
  name: "Vui lòng nhập họ tên (tối đa 80 ký tự).",
  email: "Email không đúng định dạng.",
  passShort: `Mật khẩu cần ít nhất ${MIN_PASS} ký tự.`,
  passLong: `Mật khẩu dài tối đa ${MAX_PASS} ký tự.`,
  passEmail: "Mật khẩu không nên giống email. Vui lòng chọn mật khẩu khác.",
  taken: "Email này đã có tài khoản. Bạn hãy đăng nhập.",
  captcha: "Chưa xác minh được bạn không phải robot. Vui lòng làm lại bước xác minh.",
  wrong: "Email hoặc mật khẩu không đúng.",
  slowLogin: "Bạn đã nhập sai nhiều lần. Vui lòng thử lại sau 15 phút.",
  slowSignup: "Đã tạo quá nhiều tài khoản từ mạng này. Vui lòng thử lại sau.",
  ctrl: "Dữ liệu chứa ký tự không hợp lệ.",
  resetBad: "Link đặt lại mật khẩu không đúng hoặc đã hết hạn. Bạn hãy liên hệ Bili Acoustic để nhận link mới.",
  slowReset: "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.",
  signIn: "Bạn cần đăng nhập.",
  dlSignIn: "Bạn cần đăng nhập để tải tài liệu. Hãy mở trang Bili Acoustic, đăng nhập rồi bấm tải lại trong Tài khoản của tôi.",
  dlNotOwned: "Tài khoản này chưa có sản phẩm này, nên chưa tải được. Nếu bạn đã thanh toán, hãy liên hệ Bili Acoustic.",
  rdSignIn: "Bạn cần đăng nhập lại để đọc tài liệu này.",
  rdNotOwned: "Tài khoản này hiện không có tài liệu này. Nếu bạn đã thanh toán, hãy liên hệ Bili Acoustic.",
  rdMissing: "Tài liệu này chưa đọc được trên web. Bạn hãy tải bộ .zip hoặc liên hệ Bili Acoustic.",
  dlMissing: "Bộ tài liệu này đang được cập nhật. Bạn vui lòng thử lại sau hoặc liên hệ Bili Acoustic.",
};

const EMAIL_RE = /^[^\s@"<>(),;:\\[\]]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const CTRL = /[\u0000-\u001f\u007f]/;

export async function handleAuth(request, env, url) {
  const route = url.pathname.slice("/api/auth/".length);
  const routes = { me: "GET", purchases: "GET", download: "GET", read: "GET", orders: "GET", signup: "POST", login: "POST", logout: "POST", reset: "POST", order: "POST", "order-cancel": "POST" };
  if (!routes[route]) return json({ ok: false, error: MSG.notFound }, 404);
  const allowed = routes[route] === "GET" ? ["GET", "HEAD"] : ["POST"];
  if (!allowed.includes(request.method)) return json({ ok: false, error: MSG.method }, 405, { Allow: allowed.join(", ") });

  if (!env.DB) {
    if (route === "me") return json({ user: null, enabled: false });
    return json({ ok: false, error: MSG.off }, 503);
  }
  await ensureSchema(env.DB);

  if (route === "me") return me(request, env);
  if (route === "purchases") return purchases(request, env);
  if (route === "download") return download(request, env, url);
  if (route === "read") return withSession(request, env, s => read(request, env, url, s), MSG.rdSignIn);
  if (route === "orders") return withSession(request, env, s => myOrders(env, s));

  if (!isAllowedOrigin(request.headers.get("Origin"), url)) return json({ ok: false, error: MSG.badOrigin }, 403);
  if (route === "logout") return logout(request, env, url);

  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ ok: false, error: MSG.badType }, 415);
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) return json({ ok: false, error: MSG.tooLarge }, 413);
  const raw = await readLimited(request, MAX_BODY);
  if (raw === null) return json({ ok: false, error: MSG.tooLarge }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: MSG.badType }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: MSG.badType }, 400);

  if (route === "order") return withSession(request, env, s => createOrder(env, s, body));
  if (route === "order-cancel") return withSession(request, env, s => cancelMyOrder(env, s, body));

  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (route === "signup") return signup(body, env, url, ip);
  if (route === "reset") return reset(body, env, url, ip);
  return login(body, env, url, ip);
}

/* ---------- routes ---------- */

async function withSession(request, env, fn, signIn = MSG.signIn) {
  const s = await sessionInfo(request, env);
  if (!s) return json({ ok: false, error: signIn }, 401);
  return fn(s);
}

async function me(request, env) {
  const user = await currentUser(request, env);
  return json({ user, enabled: true, captchaSiteKey: env.TURNSTILE_SECRET_KEY ? (env.TURNSTILE_SITE_KEY || null) : null });
}

async function signup(body, env, url, ip) {
  // Honeypot: người thật không thấy ô này.
  if (typeof body.website === "string" && body.website.trim() !== "") return json({ ok: false, error: MSG.captcha }, 400);

  const name = cleanLine(body.name);
  if (name === null) return json({ ok: false, error: MSG.ctrl }, 400);
  if (!name || [...name].length > 80) return json({ ok: false, error: MSG.name }, 400);
  const email = normEmail(body.email);
  if (!email) return json({ ok: false, error: MSG.email }, 400);
  const pass = typeof body.password === "string" ? body.password : "";
  const passErr = checkPassword(pass, email);
  if (passErr) return json({ ok: false, error: passErr }, 400);

  const now = Date.now();
  if (!(await underLimit(env.DB, `signup:ip:${ip}`, LIMITS.signupIp, now))) return json({ ok: false, error: MSG.slowSignup }, 429);

  if (env.TURNSTILE_SECRET_KEY) {
    const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
    if (!token || token.length > 2048) return json({ ok: false, error: MSG.captcha }, 400);
    if (!(await verifyTurnstile(token, env.TURNSTILE_SECRET_KEY, ip === "local" ? null : ip))) return json({ ok: false, error: MSG.captcha }, 403);
  }

  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return json({ ok: false, error: MSG.taken }, 409);

  const passHash = await hashPassword(pass);
  let userId;
  try {
    const r = await env.DB.prepare("INSERT INTO users (email, name, pass_hash, created_at) VALUES (?, ?, ?, ?) RETURNING id")
      .bind(email, name, passHash, now).first();
    userId = r.id;
  } catch (err) {
    if (String(err && err.message).includes("UNIQUE")) return json({ ok: false, error: MSG.taken }, 409);
    throw err;
  }
  await hit(env.DB, `signup:ip:${ip}`, LIMITS.signupIp, now);

  const cookie = await startSession(env.DB, userId, now, url);
  return json({ ok: true, user: { name, email, createdAt: now } }, 201, { "Set-Cookie": cookie });
}

async function login(body, env, url, ip) {
  const email = normEmail(body.email);
  const pass = typeof body.password === "string" ? body.password : "";
  if (!email || !pass || pass.length > MAX_PASS) return json({ ok: false, error: MSG.wrong }, 401);

  const now = Date.now();
  const ipKey = `login:ip:${ip}`, emailKey = `login:email:${email}`;
  if (!(await underLimit(env.DB, ipKey, LIMITS.loginIp, now)) || !(await underLimit(env.DB, emailKey, LIMITS.loginEmail, now))) {
    return json({ ok: false, error: MSG.slowLogin }, 429);
  }

  const user = await env.DB.prepare("SELECT id, name, email, pass_hash, created_at FROM users WHERE email = ?").bind(email).first();
  // Không có tài khoản vẫn băm thử để thời gian trả lời như nhau.
  const good = user ? await verifyPassword(pass, user.pass_hash) : (await hashPassword(pass), false);
  if (!good) {
    await hit(env.DB, ipKey, LIMITS.loginIp, now);
    await hit(env.DB, emailKey, LIMITS.loginEmail, now);
    return json({ ok: false, error: MSG.wrong }, 401);
  }
  await env.DB.prepare("DELETE FROM auth_limits WHERE key = ?").bind(emailKey).run();

  const cookie = await startSession(env.DB, user.id, now, url);
  return json({ ok: true, user: { name: user.name, email: user.email, createdAt: user.created_at } }, 200, { "Set-Cookie": cookie });
}

async function logout(request, env, url) {
  const token = readCookie(request);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256hex(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(url) });
}

// Khách chỉ xem được sản phẩm của chính mình, chỉ đọc.
async function purchases(request, env) {
  const s = await sessionInfo(request, env);
  if (!s) return json({ ok: false, error: MSG.signIn }, 401);
  const { results } = await env.DB.prepare(
    `SELECT item_id, item_kind, title, granted_at FROM purchases
     WHERE user_id = ? AND revoked_at IS NULL ORDER BY granted_at DESC`
  ).bind(s.userId).all();
  const files = await listBundles(env);
  return json({ ok: true, items: await Promise.all(results.map(async r => {
    const f = files.get(r.item_id);
    return {
      itemId: r.item_id, kind: r.item_kind, title: r.title, grantedAt: r.granted_at,
      file: f ? { name: f.name, size: f.size } : null,
      pdfs: f ? await readable(env, r.item_id, f.etag) : [],
    };
  })) });
}

// Các file PDF đọc được trên web trong bộ .zip của một sản phẩm; đọc hỏng thì coi như không có,
// khách vẫn thấy kệ sách và nút tải.
async function readable(env, id, etag) {
  try {
    const zip = await listPdfs(env, id, etag);
    return zip ? zip.pdfs.map(p => ({ name: pdfTitle(p), size: p.size })) : [];
  } catch (err) {
    console.error("zip_error", id, err && err.name);
    return [];
  }
}

const ownsItem = (env, userId, id) => env.DB.prepare("SELECT 1 FROM purchases WHERE user_id = ? AND item_id = ? AND revoked_at IS NULL")
  .bind(userId, id).first();

// Khách tải bộ tài liệu. Không có link cố định hay link ký sẵn: mỗi lần tải đều kiểm cookie phiên
// và kiểm sản phẩm còn hiệu lực, nên thu hồi là khách không tải được nữa ngay lập tức.
// Mở bằng link thường (cookie SameSite=Lax đi kèm), nên lỗi trả về chữ để khách đọc được.
async function download(request, env, url) {
  const id = url.searchParams.get("item") || "";
  if (!/^[a-z]\d{1,3}$/.test(id) || !env.FILES) return text(MSG.dlMissing, 404);
  const s = await sessionInfo(request, env);
  if (!s) return text(MSG.dlSignIn, 401);
  if (!(await ownsItem(env, s.userId, id))) return text(MSG.dlNotOwned, 403);
  const obj = request.method === "HEAD" ? await env.FILES.head(bundleKey(id)) : await env.FILES.get(bundleKey(id));
  if (!obj) return text(MSG.dlMissing, 404);
  const name = (obj.customMetadata && obj.customMetadata.name) || `${id}.zip`;
  return new Response(request.method === "HEAD" ? null : obj.body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Length": String(obj.size),
      "Content-Disposition": attachment(name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

// Khách đọc trọn tài liệu trên web: gửi file PDF trong bộ .zip, còn nén như trong .zip (X-Pdf-Method: 8
// là deflate, 0 là không nén), trình duyệt tự giải nén. Kiểm quyền ở mỗi lần mở, nên thu hồi có tác dụng ngay.
async function read(request, env, url, s) {
  const id = url.searchParams.get("item") || "", n = url.searchParams.get("file") || "0";
  if (!/^[a-z]\d{1,3}$/.test(id) || !/^\d{1,3}$/.test(n) || !env.FILES) return json({ ok: false, error: MSG.rdMissing }, 404);
  if (!(await ownsItem(env, s.userId, id))) return json({ ok: false, error: MSG.rdNotOwned }, 403);
  const zip = await listPdfs(env, id);
  const f = zip && zip.pdfs[Number(n)];
  const body = f && request.method !== "HEAD" ? await openPdf(env, id, zip.etag, f) : null;
  if (!f || (!body && request.method !== "HEAD")) return json({ ok: false, error: MSG.rdMissing }, 404);
  return new Response(body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(f.packed),
      "X-Pdf-Method": String(f.method),
      "X-Pdf-Packed": String(f.packed),
      "X-Pdf-Size": String(f.size),
      "Cache-Control": "private, no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function text(msg, status) {
  return new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

// Khách đặt mật khẩu mới bằng link dùng một lần do chủ trang tạo ở trang quản lý.
// Tài khoản và sản phẩm đã mua giữ nguyên; mọi phiên đăng nhập cũ bị đăng xuất.
async function reset(body, env, url, ip) {
  const now = Date.now();
  const ipKey = `reset:ip:${ip}`;
  if (!(await underLimit(env.DB, ipKey, LIMITS.resetIp, now))) return json({ ok: false, error: MSG.slowReset }, 429);

  const token = typeof body.token === "string" && /^[A-Za-z0-9_-]{43}$/.test(body.token) ? body.token : null;
  const row = token && await env.DB.prepare(
    `SELECT r.user_id, u.email, u.name, u.created_at FROM password_resets r JOIN users u ON u.id = r.user_id
     WHERE r.id = ? AND r.expires_at > ?`
  ).bind(await sha256hex(token), now).first();
  if (!row) {
    await hit(env.DB, ipKey, LIMITS.resetIp, now);
    return json({ ok: false, error: MSG.resetBad }, 400);
  }

  const pass = typeof body.password === "string" ? body.password : "";
  const passErr = checkPassword(pass, row.email);
  if (passErr) return json({ ok: false, error: passErr }, 400);

  const passHash = await hashPassword(pass);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET pass_hash = ? WHERE id = ?").bind(passHash, row.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
    env.DB.prepare("DELETE FROM password_resets WHERE user_id = ?").bind(row.user_id),
    env.DB.prepare("DELETE FROM auth_limits WHERE key = ?").bind(`login:email:${row.email}`),
    env.DB.prepare("INSERT INTO admin_log (at, owner_email, action, user_id, detail) VALUES (?, '', 'reset_used', ?, '')").bind(now, row.user_id),
  ]);

  const cookie = await startSession(env.DB, row.user_id, now, url);
  return json({ ok: true, user: { name: row.name, email: row.email, createdAt: row.created_at } }, 200, { "Set-Cookie": cookie });
}

/* ---------- sessions ---------- */

// Dùng chung với worker/admin.js: người đang đăng nhập và tuổi của phiên.
// Mỗi lần dùng, phiên được lùi hạn thêm SESSION_DAYS ngày (ghi CSDL tối đa mỗi ngày một lần).
export async function sessionInfo(request, env) {
  const token = readCookie(request);
  if (!token) return null;
  const id = await sha256hex(token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT u.id, u.name, u.email, u.created_at, s.created_at AS session_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.expires_at > ?`
  ).bind(id, now).first();
  if (!row) return null;
  if (await renew(env.DB, id, row.expires_at, now)) renewed.set(request, sessionCookie(token));
  return { userId: row.id, name: row.name, email: row.email, createdAt: row.created_at, sessionAt: row.session_at };
}

async function currentUser(request, env) {
  const s = await sessionInfo(request, env);
  return s ? { name: s.name, email: s.email, createdAt: s.createdAt } : null;
}

async function renew(db, id, expiresAt, now) {
  if (now + SESSION_MS - expiresAt < RENEW_EVERY_MS) return false;
  try {
    await db.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").bind(now + SESSION_MS, id).run();
    return true;
  } catch { return false; } // gia hạn hỏng lần này thì lần sau làm lại; không chặn người dùng
}

// Phiên vừa được gia hạn trong yêu cầu này: worker/index.js gửi lại cookie cùng token để
// trình duyệt cũng lùi hạn cookie (phiên cũ trước đây chỉ có cookie 30 ngày).
const renewed = new WeakMap();
export function renewedCookie(request) {
  return renewed.get(request) || null;
}

function sessionCookie(token) {
  return `${COOKIE}=${token}; Max-Age=${COOKIE_DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

async function startSession(db, userId, now, url) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = now + SESSION_MS;
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    db.prepare(`DELETE FROM sessions WHERE user_id = ? AND id NOT IN
      (SELECT id FROM sessions WHERE user_id = ? ORDER BY expires_at DESC LIMIT ?)`).bind(userId, userId, MAX_SESSIONS_PER_USER - 1),
    db.prepare("INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256hex(token), userId, now, expires),
    db.prepare("DELETE FROM auth_limits WHERE reset_at <= ?").bind(now),
  ]);
  return sessionCookie(token);
}

function clearCookie() {
  return `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function readCookie(request) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === COOKIE) {
      const v = part.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
    }
  }
  return null;
}

/* ---------- rate limits ---------- */

export async function underLimit(db, key, [max], now) {
  const row = await db.prepare("SELECT count, reset_at FROM auth_limits WHERE key = ?").bind(key).first();
  return !row || row.reset_at <= now || row.count < max;
}

export async function hit(db, key, [, windowSec], now) {
  await db.prepare(`INSERT INTO auth_limits (key, count, reset_at) VALUES (?1, 1, ?2)
    ON CONFLICT(key) DO UPDATE SET
      count = CASE WHEN reset_at <= ?3 THEN 1 ELSE count + 1 END,
      reset_at = CASE WHEN reset_at <= ?3 THEN ?2 ELSE reset_at END`)
    .bind(key, now + windowSec * 1000, now).run();
}

/* ---------- input ---------- */

export function cleanLine(v) {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFC").trim().replace(/\s+/g, " ");
  return CTRL.test(s) ? null : s;
}

function normEmail(v) {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return s.length <= 254 && EMAIL_RE.test(s) ? s : null;
}

function checkPassword(pass, email) {
  const n = [...pass].length;
  if (n < MIN_PASS) return MSG.passShort;
  if (n > MAX_PASS) return MSG.passLong;
  if (pass.trim().toLowerCase() === email || pass.trim().toLowerCase() === email.split("@")[0]) return MSG.passEmail;
  return null;
}

/* ---------- crypto ---------- */

const enc = new TextEncoder();

async function pbkdf2(pass, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}

async function hashPassword(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(pass, salt, PBKDF2_ITER);
  return `pbkdf2-sha256$${PBKDF2_ITER}$${b64url(salt)}$${b64url(hash)}`;
}

async function verifyPassword(pass, stored) {
  const [alg, iterStr, saltStr, hashStr] = String(stored).split("$");
  const iter = Number(iterStr);
  if (alg !== "pbkdf2-sha256" || !Number.isInteger(iter) || iter < 1 || iter > PBKDF2_ITER) return false;
  const want = unb64url(hashStr);
  const got = await pbkdf2(pass, unb64url(saltStr), iter);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export async function sha256hex(s) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  return [...d].map(b => b.toString(16).padStart(2, "0")).join("");
}

export function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(s) {
  const bin = atob(String(s).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
