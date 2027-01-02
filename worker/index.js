// =========================================================================
// Bili Acoustic — Worker cho /api/*
// Mọi đường dẫn khác do Cloudflare phục vụ thẳng từ dist/ (xem wrangler.jsonc); file không có thì qua staticFile().
// /api/auth/* (tài khoản khách: đăng ký, đăng nhập, đăng xuất, sản phẩm đã mua) nằm ở worker/auth.js.
// /api/admin/* (chỉ chủ trang: xem khách, cấp / thu hồi sản phẩm, link đặt lại mật khẩu, trả lời trò chuyện) ở worker/admin.js.
// /api/chat/* (khách trò chuyện trực tiếp trong khung "Cần tư vấn trực tiếp?") ở worker/chat.js.
// /api/tracks* (nhạc và video phát khi bấm vào cặp loa ở ảnh showroom) ở worker/tracks.js.
//
// Secret (Cloudflare → Settings → Variables and Secrets, hoặc .dev.vars khi chạy local):
//   RESEND_API_KEY, TURNSTILE_SECRET_KEY, CONTACT_TO_EMAIL, TURNSTILE_SITE_KEY
// Không đặt giá trị nào trong mã nguồn.
// =========================================================================

import { isAllowedOrigin, readLimited, json, verifyTurnstile } from "./lib.js";
import { handleAuth, renewedCookie } from "./auth.js";
import { handleAdmin } from "./admin.js";
import { handleChat } from "./chat.js";
import { handleTracks } from "./tracks.js";
import { ensureSchema } from "./schema.js";
import { purgeExpiredChatFiles } from "./chatfiles.js";

const MAX_BODY_BYTES = 10 * 1024;
const FROM_ADDRESS = "Bili Acoustic <onboarding@resend.dev>";
const RESEND_URL = "https://api.resend.com/emails";

export const SERVICES = [
  "Khảo sát trạm đo",
  "Đánh giá hệ đo / Gage R&R",
  "Cải tiến fixture & giới hạn test",
  "Đào tạo",
  "Mua tài liệu / khoá học",
  "Khác",
];

const MSG = {
  notConfigured: "Form chưa được cấu hình. Vui lòng liên hệ qua email hoặc điện thoại ở cuối trang.",
  badOrigin: "Yêu cầu không hợp lệ. Vui lòng tải lại trang rồi gửi lại.",
  badType: "Dữ liệu gửi lên không đúng định dạng.",
  tooLarge: "Nội dung quá dài. Vui lòng rút gọn rồi gửi lại.",
  badJson: "Dữ liệu gửi lên không đúng định dạng.",
  captcha: "Không xác minh được bạn không phải robot. Vui lòng thử lại bước xác minh rồi gửi lại.",
  sendFailed: "Chưa gửi được yêu cầu do lỗi hệ thống. Vui lòng thử lại sau ít phút hoặc gọi trực tiếp cho chúng tôi.",
  notFound: "Không tìm thấy.",
  method: "Phương thức không được hỗ trợ.",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return staticFile(request, env);

    try {
      return withRenewedCookie(request, await route(request, env, url, ctx));
    } catch (err) {
      // Không log nội dung người dùng gửi, chỉ log loại lỗi.
      console.error("api_error", err && err.name);
      return json({ ok: false, error: MSG.sendFailed }, 500);
    }
  },

  // Lịch chạy mỗi giờ (wrangler.jsonc "triggers"): xoá ảnh / tệp trò chuyện đã quá 24 giờ.
  async scheduled(event, env, ctx) {
    if (!env.DB) return;
    ctx.waitUntil((async () => {
      await ensureSchema(env.DB);
      const n = await purgeExpiredChatFiles(env);
      if (n) console.log("chat_files_purged", n);
    })().catch(err => console.error("purge_error", err && err.name)));
  },
};

/* ---------------------------------------------------------------------- */

// Cloudflare chỉ gọi tới đây khi dist/ không có file được hỏi, ví dụ vài giây đang chuyển sang bản mới.
// public/_headers gắn hạn lưu dài cho cả phản hồi 404, nên phải bỏ đi: trình duyệt mà lưu lỗi đó
// thì trang mất danh sách tài liệu / tin tức và tải lại cũng không hết.
async function staticFile(request, env) {
  const res = await env.ASSETS.fetch(request);
  if (res.status < 400) return res;
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "no-store");
  return out;
}

async function route(request, env, url, ctx) {
  if (url.pathname === "/api/contact/config") {
    if (request.method !== "GET" && request.method !== "HEAD") return json({ ok: false, error: MSG.method }, 405, { Allow: "GET, HEAD" });
    return json({ siteKey: env.TURNSTILE_SITE_KEY || null });
  }
  if (url.pathname.startsWith("/api/auth/")) return handleAuth(request, env, url);
  if (url.pathname.startsWith("/api/admin/")) return handleAdmin(request, env, url, ctx);
  if (url.pathname.startsWith("/api/chat/")) return handleChat(request, env, url, ctx);
  if (url.pathname === "/api/tracks" || url.pathname.startsWith("/api/tracks/")) return handleTracks(request, env, url);
  if (url.pathname === "/api/contact") {
    if (request.method !== "POST") return json({ ok: false, error: MSG.method }, 405, { Allow: "POST" });
    return handleContact(request, env, url);
  }
  return json({ ok: false, error: MSG.notFound }, 404);
}

// Phiên đăng nhập vừa được gia hạn (worker/auth.js): gửi kèm cookie mới hạn dài hơn,
// trừ khi phản hồi đã tự đặt cookie (đăng nhập, đăng xuất).
function withRenewedCookie(request, res) {
  const cookie = renewedCookie(request);
  if (!cookie || res.headers.has("Set-Cookie")) return res;
  const out = new Response(res.body, res);
  out.headers.append("Set-Cookie", cookie);
  return out;
}

async function handleContact(request, env, url) {
  if (!isAllowedOrigin(request.headers.get("Origin"), url)) return json({ ok: false, error: MSG.badOrigin }, 403);

  const type = (request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return json({ ok: false, error: MSG.badType }, 415);

  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return json({ ok: false, error: MSG.tooLarge }, 413);
  const raw = await readLimited(request, MAX_BODY_BYTES);
  if (raw === null) return json({ ok: false, error: MSG.tooLarge }, 413);

  let body;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: MSG.badJson }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ ok: false, error: MSG.badJson }, 400);

  // Honeypot: người thật không thấy ô này. Có dữ liệu thì trả "ok" giả, không gửi gì.
  if (typeof body.website !== "string" || body.website.trim() !== "") return json({ ok: true });

  const result = validate(body);
  if (result.error) return json({ ok: false, error: result.error }, 400);
  const data = result.data;

  if (!env.RESEND_API_KEY || !env.TURNSTILE_SECRET_KEY || !env.CONTACT_TO_EMAIL) {
    return json({ ok: false, error: MSG.notConfigured }, 503);
  }

  const human = await verifyTurnstile(data.turnstileToken, env.TURNSTILE_SECRET_KEY, request.headers.get("CF-Connecting-IP"));
  if (!human) return json({ ok: false, error: MSG.captcha }, 403);

  const sent = await sendEmail(env, data);
  if (!sent) return json({ ok: false, error: MSG.sendFailed }, 502);

  return json({ ok: true });
}

/* ---------- validation ---------- */

const EMAIL_RE = /^[^\s@"<>(),;:\\[\]]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const PHONE_RE = /^\+?[0-9][0-9 .\-()]{6,22}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
// Ký tự điều khiển (trừ xuống dòng / tab trong phần nội dung).
const CTRL_LINE = /[\u0000-\u001f\u007f]/;
const CTRL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function field(body, key, { label, max, required = false, multiline = false }) {
  const v = body[key];
  if (v === undefined || v === null) return required ? { error: `Vui lòng nhập ${label}.` } : { value: "" };
  if (typeof v !== "string") return { error: `${cap(label)} không hợp lệ.` };
  const value = multiline ? v.replace(/\r\n?/g, "\n").trim() : v.trim();
  if (required && !value) return { error: `Vui lòng nhập ${label}.` };
  if ([...value].length > max) return { error: `${cap(label)} quá dài (tối đa ${max} ký tự).` };
  if ((multiline ? CTRL_TEXT : CTRL_LINE).test(value)) return { error: `${cap(label)} chứa ký tự không hợp lệ.` };
  return { value };
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function validate(body) {
  const out = {};
  const specs = [
    ["name", { label: "họ tên", max: 100, required: true }],
    ["phone", { label: "số điện thoại", max: 25 }],
    ["email", { label: "email", max: 254 }],
    ["company", { label: "tên công ty", max: 150 }],
    ["service", { label: "dịch vụ cần hỗ trợ", max: 60, required: true }],
    ["preferredDate", { label: "ngày mong muốn", max: 10 }],
    ["message", { label: "nội dung", max: 2000, required: true, multiline: true }],
    ["turnstileToken", { label: "mã xác minh chống spam", max: 2048 }],
  ];
  for (const [key, spec] of specs) {
    const r = field(body, key, spec);
    if (r.error) return { error: r.error };
    out[key] = r.value;
  }

  if (!out.phone && !out.email) return { error: "Vui lòng nhập số điện thoại hoặc email để chúng tôi liên hệ lại." };
  if (out.email && !EMAIL_RE.test(out.email)) return { error: "Email không đúng định dạng." };
  if (out.phone) {
    const digits = out.phone.replace(/\D/g, "").length;
    if (!PHONE_RE.test(out.phone) || digits < 9 || digits > 15) return { error: "Số điện thoại không đúng định dạng." };
  }
  if (!SERVICES.includes(out.service)) return { error: "Vui lòng chọn dịch vụ cần hỗ trợ." };
  if (out.preferredDate) {
    const m = DATE_RE.exec(out.preferredDate);
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!m || d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
      return { error: "Ngày mong muốn không hợp lệ." };
    }
  }
  if (!out.turnstileToken) return { error: "Vui lòng hoàn tất bước xác minh chống spam." };
  return { data: out };
}

/* ---------- Email (Resend) ---------- */

const escapeHtml = s => String(s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function vnTime(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", hourCycle: "h23",
    weekday: "long", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.hour}:${parts.minute}:${parts.second} ${parts.weekday}, ${parts.day}/${parts.month}/${parts.year} (giờ Việt Nam, GMT+7)`;
}

function vnDate(iso) {
  const m = DATE_RE.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

export function buildEmail(d, now = new Date()) {
  const sentAt = vnTime(now);
  const rows = [
    ["Họ tên", d.name],
    ["Điện thoại", d.phone || "—"],
    ["Email", d.email || "—"],
    ["Công ty", d.company || "—"],
    ["Dịch vụ", d.service],
    ["Ngày mong muốn", d.preferredDate ? vnDate(d.preferredDate) : "—"],
    ["Thời gian gửi", sentAt],
  ];
  const subject = `[Bili Acoustic] ${d.service} – ${d.name}`.replace(/[\r\n]+/g, " ");

  const text = [
    "Yêu cầu mới từ form Liên hệ / Đặt lịch khảo sát trên website Bili Acoustic.",
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    "Nội dung:",
    d.message,
    "",
    d.email ? "Bấm Trả lời để phản hồi trực tiếp cho khách." : "Khách không để lại email, hãy gọi lại theo số điện thoại.",
  ].join("\n");

  const td = "padding:8px 12px;border-bottom:1px solid #e6dcc6;vertical-align:top";
  const html = `<!doctype html><html lang="vi"><body style="margin:0;padding:24px;background:#f6f1e6;font-family:Arial,Helvetica,sans-serif;color:#1b1710">
<div style="max-width:620px;margin:0 auto;background:#fff;border:1px solid #e6dcc6">
<div style="padding:18px 20px;background:#0b0a09;color:#e6cf9c;font-size:18px;letter-spacing:.08em">BILI ACOUSTIC · Yêu cầu mới</div>
<table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">
${rows.map(([k, v]) => `<tr><td style="${td};width:150px;color:#6e6758">${escapeHtml(k)}</td><td style="${td}">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<div style="padding:16px 20px;font-size:14px;line-height:1.6"><div style="color:#6e6758;margin-bottom:6px">Nội dung</div><div style="white-space:pre-wrap">${escapeHtml(d.message)}</div></div>
<div style="padding:12px 20px;border-top:1px solid #e6dcc6;font-size:12px;color:#6e6758">${d.email ? "Bấm Trả lời để phản hồi trực tiếp cho khách." : "Khách không để lại email, hãy gọi lại theo số điện thoại."}</div>
</div></body></html>`;

  return { subject, text, html };
}

async function sendEmail(env, d) {
  const { subject, text, html } = buildEmail(d);
  const payload = { from: FROM_ADDRESS, to: [env.CONTACT_TO_EMAIL], subject, text, html };
  if (d.email) payload.reply_to = d.email;
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) { console.error("resend_http", res.status); return false; }
    return true;
  } catch (err) {
    console.error("resend_fetch", err && err.name);
    return false;
  }
}

