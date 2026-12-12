// =========================================================================
// Bili Acoustic — đơn hàng và thanh toán chuyển khoản (bảng orders, xem worker/schema.js).
//
// Khách (đã đăng nhập), gọi qua /api/auth/*:
//   POST /api/auth/order         → { items: ["d1","d2"] } tạo đơn, trả mã đơn + thông tin chuyển khoản + chuỗi QR
//   GET  /api/auth/orders        → đơn của khách (đơn chờ thanh toán kèm thông tin chuyển khoản)
//   POST /api/auth/order-cancel  → { code } khách huỷ đơn đang chờ của mình
// Chủ trang, gọi qua /api/admin/*:
//   GET  /api/admin/orders?status=pending|all&q=  → danh sách đơn (tối đa 100)
//   POST /api/admin/order-paid   → { code, note } xác nhận đã nhận tiền → cấp mọi sản phẩm trong đơn
//   POST /api/admin/order-cancel → { code, reason } huỷ đơn
//
// Giá luôn lấy từ src/data.js ở máy chủ, không tin số tiền trình duyệt gửi lên.
// Mã đơn "BILI" + 8 chữ số là nội dung chuyển khoản; phần số dùng được làm orderCode nếu sau này nối payOS.
// =========================================================================

import { json } from "./lib.js";
import { ITEMS } from "./catalog.js";
import { payConfig, vietQR } from "./vietqr.js";
import { cleanLine } from "./auth.js";

export const MAX_PENDING = 5;
const MAX_ITEMS = 20;

const MSG = {
  signIn: "Bạn cần đăng nhập để thanh toán.",
  noPay: "Bili Acoustic chưa cài đặt tài khoản nhận tiền nên chưa tạo được đơn. Bạn vui lòng liên hệ qua Zalo 0328 225 886.",
  empty: "Giỏ hàng đang trống.",
  badItem: "Có món không còn bán trong giỏ. Vui lòng tải lại trang rồi thử lại.",
  allOwned: "Bạn đã có tất cả sản phẩm trong giỏ rồi. Xem trong Tài khoản của tôi.",
  tooMany: `Bạn đang có ${MAX_PENDING} đơn chờ thanh toán. Hãy thanh toán hoặc huỷ bớt đơn cũ trong Tài khoản của tôi.`,
  noOrder: "Không tìm thấy đơn này.",
  notPending: "Đơn này không còn ở trạng thái chờ thanh toán.",
  notOpen: "Đơn này đã được xác nhận thanh toán, không huỷ được.",
  badNote: "Ghi chú tối đa 200 ký tự, không có ký tự lạ.",
};

export const STATUS = { pending: "Chờ thanh toán", paid: "Đã thanh toán", cancelled: "Đã huỷ" };

/* ---------- khách ---------- */

export async function createOrder(env, s, body) {
  const pay = payConfig(env);
  if (!pay) return json({ ok: false, error: MSG.noPay }, 503);
  const ids = Array.isArray(body.items) ? [...new Set(body.items)] : null;
  if (!ids || !ids.length) return json({ ok: false, error: MSG.empty }, 400);
  if (ids.length > MAX_ITEMS || ids.some(id => typeof id !== "string")) return json({ ok: false, error: MSG.badItem }, 400);
  const items = ids.map(id => ITEMS.get(id));
  if (items.some(it => !it || !Number.isInteger(it.price) || it.price <= 0)) return json({ ok: false, error: MSG.badItem }, 400);

  const { results: owned } = await env.DB.prepare("SELECT item_id FROM purchases WHERE user_id = ? AND revoked_at IS NULL").bind(s.userId).all();
  const have = new Set(owned.map(r => r.item_id));
  const buy = items.filter(it => !have.has(it.id));
  if (!buy.length) return json({ ok: false, error: MSG.allOwned, owned: [...have] }, 409);

  const lines = buy.map(it => ({ id: it.id, kind: it.kind, title: it.title, price: it.price }));
  const amount = lines.reduce((sum, l) => sum + l.price, 0);
  const skipped = items.filter(it => have.has(it.id)).map(it => it.id);

  // Khách bấm Thanh toán lại với đúng các món đó (cùng giá): trả lại đơn đang chờ, không tạo mã mới,
  // để khách không chuyển tiền hai lần cho hai mã khác nhau.
  const { results: open } = await env.DB.prepare("SELECT code, items, amount, status, created_at FROM orders WHERE user_id = ? AND status = 'pending'").bind(s.userId).all();
  const key = o => o.map(l => `${l.id}:${l.price}`).sort().join(",");
  const same = open.find(o => o.amount === amount && key(parseItems(o.items)) === key(lines));
  if (same) return json({ ok: true, order: view(same, pay), skipped, reused: true });
  if (open.length >= MAX_PENDING) return json({ ok: false, error: MSG.tooMany }, 429);

  const now = Date.now();
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    try {
      await env.DB.prepare("INSERT INTO orders (code, user_id, items, amount, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)")
        .bind(code, s.userId, JSON.stringify(lines), amount, now).run();
      return json({
        ok: true,
        order: view({ code, items: JSON.stringify(lines), amount, status: "pending", created_at: now }, pay),
        skipped,
      }, 201);
    } catch (err) {
      if (!String(err && err.message).includes("UNIQUE")) throw err;
    }
  }
  throw new Error("order_code_collision");
}

export async function myOrders(env, s) {
  const { results } = await env.DB.prepare(
    `SELECT code, items, amount, status, created_at, closed_at FROM orders WHERE user_id = ?
     ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 20`
  ).bind(s.userId).all();
  const pay = payConfig(env);
  return json({ ok: true, orders: results.map(r => view(r, pay)) });
}

export async function cancelMyOrder(env, s, body) {
  const code = toCode(body.code);
  const row = code && await env.DB.prepare("SELECT status FROM orders WHERE code = ? AND user_id = ?").bind(code, s.userId).first();
  if (!row) return json({ ok: false, error: MSG.noOrder }, 404);
  if (row.status !== "pending") return json({ ok: false, error: row.status === "paid" ? MSG.notOpen : MSG.notPending }, 409);
  await env.DB.prepare("UPDATE orders SET status = 'cancelled', closed_at = ?, closed_by = 'customer' WHERE code = ? AND user_id = ? AND status = 'pending'")
    .bind(Date.now(), code, s.userId).run();
  return json({ ok: true });
}

// Đơn như khách thấy. Chỉ đơn đang chờ mới kèm thông tin chuyển khoản và chuỗi QR.
function view(r, pay) {
  const o = {
    code: r.code, items: parseItems(r.items), amount: r.amount, status: r.status,
    createdAt: r.created_at, closedAt: r.closed_at ?? null,
  };
  if (r.status === "pending" && pay) {
    o.pay = {
      bank: pay.bank, account: pay.account, name: pay.name, amount: r.amount, content: r.code,
      qr: vietQR({ bin: pay.bin, account: pay.account, amount: r.amount, info: r.code }),
    };
  }
  return o;
}

/* ---------- chủ trang ---------- */

export async function adminOrders(env, url) {
  const status = url.searchParams.get("status") === "all" ? null : "pending";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 100);
  const where = [], args = [];
  if (status) { where.push("o.status = ?"); args.push(status); }
  if (q) { where.push("(instr(lower(o.code), ?) > 0 OR instr(lower(u.email), ?) > 0 OR instr(lower(u.name), ?) > 0)"); args.push(q, q, q); }
  const { results } = await env.DB.prepare(
    `SELECT o.code, o.items, o.amount, o.status, o.created_at, o.closed_at, o.closed_by, o.note,
            u.id AS user_id, u.name, u.email
     FROM orders o JOIN users u ON u.id = o.user_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""}
     ORDER BY o.created_at DESC LIMIT 100`
  ).bind(...args).all();
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'").first();
  return json({
    ok: true,
    pendingCount: pending.n,
    payReady: Boolean(payConfig(env)),
    orders: results.map(r => ({
      code: r.code, items: parseItems(r.items), amount: r.amount, status: r.status,
      createdAt: r.created_at, closedAt: r.closed_at, closedBy: r.closed_by, note: r.note,
      customer: { id: r.user_id, name: r.name, email: r.email },
    })),
  });
}

// Xác nhận đã nhận tiền: đổi trạng thái đơn và ghi từng sản phẩm vào purchases trong cùng một lô (D1 batch
// chạy như một giao dịch). Sản phẩm khách đang có sẵn thì bỏ qua. Đơn khách đã huỷ vẫn xác nhận được,
// phòng khi khách huỷ rồi vẫn chuyển tiền.
export async function markPaid(env, owner, body, log) {
  const code = toCode(body.code);
  const note = cleanLine(body.note);
  if (note === null || [...note].length > 200) return json({ ok: false, error: MSG.badNote }, 400);
  const row = code && await env.DB.prepare("SELECT id, user_id, items, amount, status FROM orders WHERE code = ?").bind(code).first();
  if (!row) return json({ ok: false, error: MSG.noOrder }, 404);
  if (row.status === "paid") return json({ ok: false, error: "Đơn này đã được xác nhận trước đó." }, 409);

  const now = Date.now();
  const items = parseItems(row.items);
  const grantNote = `Đơn ${code}${note ? " · " + note : ""}`.slice(0, 200);
  const stmts = [
    env.DB.prepare("UPDATE orders SET status = 'paid', closed_at = ?, closed_by = ?, note = ? WHERE id = ? AND status IN ('pending','cancelled')")
      .bind(now, owner.email, note, row.id),
    ...items.map(it => env.DB.prepare(
      `INSERT OR IGNORE INTO purchases (user_id, item_id, item_kind, title, amount, method, note, granted_at, granted_by)
       SELECT ?, ?, ?, ?, ?, 'transfer', ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND status = 'paid' AND closed_at = ? AND closed_by = ?)`
    ).bind(row.user_id, it.id, it.kind, it.title, it.price, grantNote, now, owner.email, row.id, now, owner.email)),
  ];
  const out = await env.DB.batch(stmts);
  if (!out[0].meta.changes) return json({ ok: false, error: MSG.notPending }, 409);
  const granted = out.slice(1).reduce((n, r) => n + (r.meta.changes || 0), 0);
  await log(env, owner, "order_paid", row.user_id, `${code} · ${row.amount}₫ · cấp ${granted}/${items.length} sản phẩm${note ? ` · ${note}` : ""}`, now);
  return json({ ok: true, granted, total: items.length });
}

export async function adminCancel(env, owner, body, log) {
  const code = toCode(body.code);
  const reason = cleanLine(body.reason);
  if (reason === null || [...reason].length > 200) return json({ ok: false, error: MSG.badNote }, 400);
  const row = code && await env.DB.prepare("SELECT user_id, status FROM orders WHERE code = ?").bind(code).first();
  if (!row) return json({ ok: false, error: MSG.noOrder }, 404);
  if (row.status !== "pending") return json({ ok: false, error: MSG.notPending }, 409);
  const now = Date.now();
  const r = await env.DB.prepare("UPDATE orders SET status = 'cancelled', closed_at = ?, closed_by = ?, note = ? WHERE code = ? AND status = 'pending'")
    .bind(now, owner.email, reason, code).run();
  if (!r.meta.changes) return json({ ok: false, error: MSG.notPending }, 409);
  await log(env, owner, "order_cancel", row.user_id, `${code}${reason ? ` · ${reason}` : ""}`, now);
  return json({ ok: true });
}

/* ---------- tiện ích ---------- */

function newCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 90000000 + 10000000;
  return "BILI" + n;
}

function toCode(v) {
  if (typeof v !== "string") return null;
  const c = v.trim().toUpperCase();
  return /^BILI\d{8}$/.test(c) ? c : null;
}

function parseItems(s) {
  try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; }
}
