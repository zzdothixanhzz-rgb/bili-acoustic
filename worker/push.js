// =========================================================================
// Bili Acoustic — thông báo đẩy (Web Push) cho app "Bili_Acoustics" của chủ trang.
//
// App = trang /quan-ly/ cài từ trình duyệt lên màn hình chính (public/quan-ly/manifest.webmanifest,
// service worker public/quan-ly/sw.js). Khi khách nhắn trong khung trò chuyện, Worker gửi thông báo
// tới mọi máy chủ trang đã bật thông báo, kể cả lúc app đang đóng.
//
// Chuẩn dùng: VAPID (RFC 8292, chữ ký ES256) + mã hoá nội dung aes128gcm (RFC 8291 / 8188).
// Viết bằng WebCrypto có sẵn trong Worker, không cần thư viện ngoài.
//
// Khoá VAPID: nếu có biến VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY (JWK) trên Cloudflare thì dùng;
// không có thì Worker tự tạo một cặp khoá ở lần đầu và cất trong D1 (bảng push_vapid, một dòng).
// Bản xem trước và trang chính dùng chung D1 nên dùng chung khoá.
//
// Bảng push_subscriptions: mỗi máy đã bật thông báo một dòng (endpoint + khoá của trình duyệt).
// Chỉ gửi tới máy của email còn nằm trong site_owners. Dịch vụ đẩy trả 404/410 thì xoá dòng đó.
// =========================================================================

const enc = new TextEncoder();

// Chỉ gửi tới máy chủ đẩy thật của các trình duyệt, tránh Worker bị dùng để gọi địa chỉ lạ.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/,
];

export function validEndpoint(v) {
  if (typeof v !== "string" || v.length > 1000) return false;
  let u;
  try { u = new URL(v); } catch { return false; }
  return u.protocol === "https:" && !u.username && !u.password && !u.port && PUSH_HOSTS.some(re => re.test(u.hostname));
}

/* ---------- base64url ---------- */

export function b64u(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64u(str) {
  const s = str.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/* ---------- khoá VAPID ---------- */

let vapidCache = null;

export async function getVapid(env) {
  if (vapidCache) return vapidCache;
  let publicKey, privateJwk;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    publicKey = env.VAPID_PUBLIC_KEY;
    privateJwk = JSON.parse(env.VAPID_PRIVATE_KEY);
  } else {
    let row = await env.DB.prepare("SELECT public_key, private_jwk FROM push_vapid WHERE id = 1").first();
    if (!row) {
      const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      const pub = b64u(await crypto.subtle.exportKey("raw", pair.publicKey));
      const jwk = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.privateKey));
      // Hai yêu cầu cùng tạo một lúc: chỉ dòng ghi trước được giữ, cả hai đọc lại dòng đó.
      await env.DB.prepare("INSERT OR IGNORE INTO push_vapid (id, public_key, private_jwk, created_at) VALUES (1, ?, ?, ?)")
        .bind(pub, jwk, Date.now()).run();
      row = await env.DB.prepare("SELECT public_key, private_jwk FROM push_vapid WHERE id = 1").first();
    }
    publicKey = row.public_key;
    privateJwk = JSON.parse(row.private_jwk);
  }
  const key = await crypto.subtle.importKey("jwk", privateJwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapidCache = { publicKey, key };
  return vapidCache;
}

async function vapidHeader(vapid, endpoint, subject) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, vapid.key, enc.encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${vapid.publicKey}`;
}

/* ---------- mã hoá nội dung (RFC 8291, aes128gcm) ---------- */

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

export async function encryptPayload(p256dh, authSecret, plaintext) {
  const uaPublic = unb64u(p256dh);
  const auth = unb64u(authSecret);
  if (uaPublic.length !== 65 || auth.length !== 16) throw new Error("bad_subscription_keys");

  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));

  const ikm = await hkdf(auth, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const data = concat(typeof plaintext === "string" ? enc.encode(plaintext) : plaintext, new Uint8Array([2]));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, data));

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = 65;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/* ---------- gửi ---------- */

// Gửi một thông báo tới một máy. Trả về mã HTTP của dịch vụ đẩy (0 nếu không kết nối được).
export async function sendPush(env, sub, message, { subject, topic, ttl = 24 * 3600, urgency = "high" } = {}) {
  if (!validEndpoint(sub.endpoint)) return 0;
  const vapid = await getVapid(env);
  const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(message));
  const headers = {
    Authorization: await vapidHeader(vapid, sub.endpoint, subject),
    "Content-Encoding": "aes128gcm",
    "Content-Type": "application/octet-stream",
    TTL: String(ttl),
    Urgency: urgency,
  };
  if (topic) headers.Topic = topic.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
  try {
    const res = await fetch(sub.endpoint, { method: "POST", headers, body, signal: AbortSignal.timeout(10000) });
    if (!res.ok) console.error("push_http", res.status);
    return res.status;
  } catch (err) {
    console.error("push_fetch", err && err.name);
    return 0;
  }
}

export function pushSubject(env, url) {
  return `mailto:${env.CONTACT_TO_EMAIL || "owner@" + url.hostname}`;
}

// Gửi tới mọi máy của chủ trang (hoặc chỉ một email). Máy hết hạn (404/410) thì xoá.
export async function pushToOwners(env, url, message, opts = {}) {
  const { results } = opts.email
    ? await env.DB.prepare("SELECT p.* FROM push_subscriptions p JOIN site_owners o ON o.email = p.owner_email WHERE p.owner_email = ?").bind(opts.email).all()
    : await env.DB.prepare("SELECT p.* FROM push_subscriptions p JOIN site_owners o ON o.email = p.owner_email").all();
  const subject = pushSubject(env, url);
  const now = Date.now();
  const statuses = await Promise.all(results.map(async sub => {
    let status = 0;
    try { status = await sendPush(env, sub, message, { subject, topic: opts.topic }); }
    catch (err) { console.error("push_error", err && err.message); }
    if (status === 404 || status === 410) {
      await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?").bind(sub.id).run();
    } else if (status >= 200 && status < 300) {
      await env.DB.prepare("UPDATE push_subscriptions SET last_ok_at = ?, fail_count = 0 WHERE id = ?").bind(now, sub.id).run();
    } else {
      await env.DB.prepare("UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE id = ?").bind(sub.id).run();
    }
    return status;
  }));
  return { devices: results.length, sent: statuses.filter(s => s >= 200 && s < 300).length };
}

// Báo tin nhắn trò chuyện mới của khách. Chạy nền (ctx.waitUntil), lỗi không ảnh hưởng tin nhắn.
export function pushChatMessage(env, ctx, url, conv, text, isNew) {
  if (!env.DB) return;
  const body = text.length > 180 ? `${text.slice(0, 177)}…` : text;
  const job = pushToOwners(env, url, {
    title: isNew ? `Khách mới nhắn: ${conv.name}` : `${conv.name} nhắn`,
    body,
    tag: `chat-${conv.id}`,
    url: `/quan-ly/#tro-chuyen-${conv.id}`,
  }, { topic: `chat-${conv.id}` }).catch(err => console.error("push_chat", err && err.message));
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
}
