// =========================================================================
// Bili Acoustic — tiện ích dùng chung cho các API trong worker/.
// =========================================================================

export function isAllowedOrigin(origin, url) {
  if (!origin) return false;
  let o;
  try { o = new URL(origin); } catch { return false; }
  if (o.host === url.host && (o.protocol === "https:" || isLocal(o.hostname))) return true;
  // Khi dev: trang chạy ở Vite (localhost:5173) gọi sang wrangler dev (localhost:8787).
  return isLocal(o.hostname) && isLocal(url.hostname);
}
export const isLocal = h => h === "localhost" || h === "127.0.0.1" || h === "[::1]";

export async function readLimited(request, limit) {
  if (!request.body) return "";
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
  return new TextDecoder().decode(all);
}

export function json(obj, status = 200, extra = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const [k, v] of Object.entries(extra)) {
    if (Array.isArray(v)) v.forEach(x => headers.append(k, x));
    else headers.set(k, v);
  }
  return new Response(JSON.stringify(obj), { status, headers });
}

/* ---------- Turnstile ---------- */

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstile(token, secret, ip) {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  try {
    const res = await fetch(SITEVERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(10000) });
    if (!res.ok) { console.error("turnstile_http", res.status); return false; }
    const out = await res.json();
    if (out.success !== true) console.error("turnstile_rejected", (out["error-codes"] || []).join(","));
    return out.success === true;
  } catch (err) {
    console.error("turnstile_fetch", err && err.name);
    return false;
  }
}
