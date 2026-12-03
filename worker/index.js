// =========================================================================
// Bili Acoustic — Worker
// Chỉ xử lý /api/*. Mọi đường dẫn khác trả về file tĩnh trong dist/ (env.ASSETS).
//
// POST /api/contact  — nhận form liên hệ / đặt lịch khảo sát, gửi email qua Resend.
//
// Biến cấu hình (Cloudflare → Worker → Settings → Variables and Secrets):
//   EMAIL_API_KEY         (Secret)  API key của Resend. Thiếu → form báo lỗi, trang vẫn chạy.
//   CONTACT_TO_EMAIL      (Text)    Email nhận yêu cầu. Mặc định đặt trong wrangler.jsonc.
//   CONTACT_FROM_EMAIL    (Text)    Tuỳ chọn. Mặc định "Bili Acoustic <onboarding@resend.dev>".
//   TURNSTILE_SECRET_KEY  (Secret)  Tuỳ chọn. Có giá trị → bắt buộc xác minh Turnstile.
// =========================================================================

const TOPICS = {
  "khao-sat": "Đặt lịch khảo sát trạm đo",
  "khoa-hoc": "Tư vấn khoá học",
  "tai-lieu": "Mua tài liệu / xuất hoá đơn",
  "khac": "Câu hỏi khác",
};

const MIN_FILL_MS = 3000; // người thật cần ít nhất vài giây để điền form

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/contact") {
      if (request.method !== "POST") return json({ ok: false, error: "Phương thức không hợp lệ." }, 405, { Allow: "POST" });
      try {
        return await handleContact(request, env);
      } catch (err) {
        console.error("contact error", err && err.stack || err);
        return json({ ok: false, error: "Có lỗi khi gửi. Vui lòng gọi hoặc nhắn Zalo cho bên mình." }, 500);
      }
    }
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "Không tìm thấy." }, 404);
    return env.ASSETS.fetch(request);
  },
};

async function handleContact(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: "Nguồn gửi không hợp lệ." }, 403);

  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > 20000) return json({ ok: false, error: "Nội dung quá dài." }, 413);

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Dữ liệu không hợp lệ." }, 400); }

  // Bẫy bot: ô ẩn phải để trống, và form không thể được điền xong trong nháy mắt.
  // Trả "ok" để bot không biết mình bị chặn.
  if (str(body.website)) return json({ ok: true });
  const startedAt = Number(body.t);
  if (!startedAt || Date.now() - startedAt < MIN_FILL_MS) return json({ ok: true });

  const f = {
    name: str(body.name, 80),
    phone: str(body.phone, 30),
    email: str(body.email, 120),
    company: str(body.company, 120),
    topic: TOPICS[body.topic] ? body.topic : "khac",
    message: str(body.message, 3000),
  };

  const errors = {};
  if (f.name.length < 2) errors.name = "Vui lòng nhập họ tên.";
  if (!f.phone && !f.email) errors.phone = "Cần ít nhất số điện thoại hoặc email.";
  if (f.phone && !/^[+\d][\d\s.\-()]{7,}$/.test(f.phone)) errors.phone = "Số điện thoại chưa đúng.";
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) errors.email = "Email chưa đúng.";
  if (f.message.length < 10) errors.message = "Vui lòng mô tả ngắn nhu cầu (ít nhất 10 ký tự).";
  if (Object.keys(errors).length) return json({ ok: false, error: "Vui lòng kiểm tra lại thông tin.", fields: errors }, 422);

  if (env.TURNSTILE_SECRET_KEY) {
    const passed = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, str(body.turnstile, 4096), request.headers.get("CF-Connecting-IP"));
    if (!passed) return json({ ok: false, error: "Chưa xác minh được bạn không phải robot. Vui lòng thử lại." }, 400);
  }

  if (!env.EMAIL_API_KEY || !env.CONTACT_TO_EMAIL) {
    console.error("contact: thiếu EMAIL_API_KEY hoặc CONTACT_TO_EMAIL");
    return json({ ok: false, error: "Form đang bảo trì. Vui lòng gọi hoặc nhắn Zalo 0328 225 886." }, 503);
  }

  const topicLabel = TOPICS[f.topic];
  const rows = [
    ["Nhu cầu", topicLabel],
    ["Họ tên", f.name],
    ["Điện thoại", f.phone || "—"],
    ["Email", f.email || "—"],
    ["Công ty", f.company || "—"],
  ];
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n") + `\n\nNội dung:\n${f.message}\n`;
  const html =
    `<h2 style="font-family:Georgia,serif;margin:0 0 12px">${esc(topicLabel)}</h2>` +
    `<table style="border-collapse:collapse;font:14px/1.5 Arial,sans-serif">` +
    rows.map(([k, v]) => `<tr><td style="padding:4px 16px 4px 0;color:#777">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join("") +
    `</table><p style="font:14px/1.6 Arial,sans-serif;white-space:pre-wrap;margin-top:16px">${esc(f.message)}</p>` +
    `<p style="font:12px Arial,sans-serif;color:#999;margin-top:24px">Gửi từ form liên hệ trên website Bili Acoustic.</p>`;

  const payload = {
    from: env.CONTACT_FROM_EMAIL || "Bili Acoustic <onboarding@resend.dev>",
    to: env.CONTACT_TO_EMAIL.split(",").map(s => s.trim()).filter(Boolean),
    subject: `[Bili] ${topicLabel} — ${f.name}`,
    text,
    html,
  };
  if (f.email) payload.reply_to = f.email;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.EMAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error("resend error", res.status, await res.text());
    return json({ ok: false, error: "Chưa gửi được yêu cầu. Vui lòng gọi hoặc nhắn Zalo 0328 225 886." }, 502);
  }
  return json({ ok: true });
}

async function verifyTurnstile(secret, token, ip) {
  if (!token) return false;
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const data = await r.json().catch(() => ({}));
  return data.success === true;
}

function str(v, max = 200) {
  return typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "";
}
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
}
