// =========================================================================
// Bili Acoustic — trang quản lý khách (/quan-ly/), chỉ chủ trang dùng.
// Mọi quyền kiểm ở Worker (worker/admin.js): trang này không chứa dữ liệu, người không phải
// chủ trang mở ra chỉ thấy ô đăng nhập. Dữ liệu khách hiển thị bằng textContent, không chèn HTML.
// =========================================================================

import { checkFile, TYPE_HELP, ACCEPT, EXPIRED_TEXT, keepText } from "./chatfiles.js";

const $ = id => document.getElementById(id);
const vnd = n => n.toLocaleString("vi-VN") + "₫";
const vnDate = ms => new Date(ms).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const vnTime = ms => new Date(ms).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
const ACTIONS = { grant: "Cấp", revoke: "Thu hồi", reset_link: "Tạo link đặt lại mật khẩu", reset_used: "Khách đã đặt mật khẩu mới", bundle_upload: "Tải lên bộ tài liệu", order_paid: "Xác nhận đã nhận tiền", order_cancel: "Huỷ đơn" };
const mb = b => b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`;

let catalog = [], methods = {}, current = null, searchTimer;

/* ---------- DOM helper: h("tag.class", {attr}, ...children) ---------- */
function h(sel, attrs, ...kids){
  const [tag, ...cls] = sel.split(".");
  const el = document.createElement(tag || "div");
  if(cls.length) el.className = cls.join(" ");
  for(const [k, v] of Object.entries(attrs || {})){
    if(v === false || v == null) continue;
    if(k === "text") el.textContent = v;
    else if(k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for(const c of kids.flat()) if(c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

let tt;
function toast(msg){ const el = $("toast"); el.textContent = msg; el.hidden = false; clearTimeout(tt); tt = setTimeout(() => el.hidden = true, 2800); }

async function api(path, body){
  const opt = { credentials: "same-origin", headers: { Accept: "application/json" } };
  if(body !== undefined){ opt.method = "POST"; opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  const r = await fetch(path, opt);
  let j = {};
  try{ j = await r.json(); }catch{}
  if(r.status === 401 && j.reauth){ showGate(j.error); throw new Error("reauth"); }
  if(r.status === 404 && path === "/api/admin/me") return { ok: false, notOwner: true };
  return { ok: r.ok && j.ok !== false, status: r.status, data: j };
}

/* ---------- vào trang ---------- */
async function start(){
  $("loading").hidden = false; $("gate").hidden = true; $("app").hidden = true;
  let me;
  try{ me = await api("/api/admin/me"); }catch(e){ if(e.message === "reauth") return; me = { ok: false }; }
  $("loading").hidden = true;
  if(!me.ok){
    const signedIn = await fetch("/api/auth/me", { credentials: "same-origin" }).then(r => r.json()).then(j => j.user).catch(() => null);
    showGate(signedIn ? `Bạn đang đăng nhập bằng ${signedIn.email}, đây không phải tài khoản chủ trang. Đăng nhập bằng tài khoản chủ trang để tiếp tục.` : "");
    return;
  }
  catalog = me.data.items; methods = me.data.methods;
  $("who").textContent = me.data.owner.email; $("who").hidden = false; $("logout").hidden = false;
  $("app").hidden = false; $("files").hidden = false; $("tracks").hidden = false; $("orders").hidden = false; $("tro-chuyen").hidden = false;
  loadOrders(); loadPeople(); loadFiles(); loadTracks(); chatStart(); appPanel();
}

function showGate(note){
  $("loading").hidden = true; $("app").hidden = true; $("files").hidden = true; $("tracks").hidden = true; $("orders").hidden = true; $("gate").hidden = false;
  chatStop();
  $("gateNote").textContent = note || "Trang này chỉ dành cho chủ trang Bili Acoustic.";
  $("g-email").focus();
}

$("gateForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.currentTarget, st = f.querySelector(".form-status"), btn = f.querySelector(".btn");
  const email = $("g-email").value.trim(), password = $("g-pass").value;
  if(!email || !password){ st.textContent = "Vui lòng nhập email và mật khẩu."; st.className = "form-status err"; return; }
  btn.disabled = true; st.textContent = "Đang đăng nhập…"; st.className = "form-status";
  try{
    const { ok, data } = await api("/api/auth/login", { email, password });
    if(!ok){ st.textContent = data.error || "Chưa đăng nhập được."; st.className = "form-status err"; $("g-pass").select(); return; }
    f.reset(); st.textContent = "";
    start();
  }catch{ st.textContent = "Không kết nối được. Vui lòng thử lại."; st.className = "form-status err"; }
  finally{ btn.disabled = false; }
});
document.addEventListener("click", e => {
  const t = e.target.closest(".pw-toggle"); if(!t) return;
  const inp = $(t.getAttribute("aria-controls")); const on = inp.type === "password";
  inp.type = on ? "text" : "password"; t.textContent = on ? "Ẩn" : "Hiện"; t.setAttribute("aria-pressed", on);
});
$("logout").addEventListener("click", async () => {
  await api("/api/auth/logout", {}).catch(() => {});
  $("who").hidden = true; $("logout").hidden = true; $("files").hidden = true; $("tracks").hidden = true; $("orders").hidden = true; current = null;
  showGate("Bạn đã đăng xuất.");
});

/* ---------- đơn hàng ---------- */
const ORDER_STATUS = { pending: "Chờ thanh toán", paid: "Đã nhận tiền", cancelled: "Đã huỷ" };
let orderTimer;
async function loadOrders(){
  const box = $("ordersBody");
  const q = $("oq").value.trim(), status = $("ostatus").value;
  let res;
  try{ res = await api(`/api/admin/orders?status=${status}${q ? "&q=" + encodeURIComponent(q) : ""}`); }catch{ return; }
  const { ok, data } = res;
  if(!ok){ box.replaceChildren(h("p.adm-msg", { text: data.error || "Chưa tải được đơn hàng." })); return; }
  $("ordersCount").textContent = `· ${data.pendingCount} chờ thanh toán`;
  const warn = $("ordersWarn");
  if(!data.payReady && !warn) $("ordersNote").after(h("p.adm-note.adm-warn", { id: "ordersWarn", text: "Chưa có tài khoản nhận tiền trong Cloudflare (PAY_BANK_BIN, PAY_BANK_NAME, PAY_ACCOUNT_NO, PAY_ACCOUNT_NAME), nên khách bấm Thanh toán sẽ chưa tạo được đơn. Cách nhập: docs/THANH_TOAN.md." }));
  if(data.payReady && warn) warn.remove();
  if(!data.orders.length){ box.replaceChildren(h("p.adm-msg", { text: q ? "Không có đơn khớp từ khoá." : status === "pending" ? "Không có đơn nào chờ thanh toán." : "Chưa có đơn nào." })); return; }
  box.replaceChildren(h("div.adm-table", null, h("table", null,
    h("thead", null, h("tr", null, ["Mã đơn", "Khách", "Sản phẩm", "Số tiền", "Trạng thái", ""].map(t => h("th", { text: t })))),
    h("tbody", null, data.orders.map(o => {
      const status = o.status === "pending" ? ORDER_STATUS.pending
        : `${ORDER_STATUS[o.status] || o.status} ${o.closedAt ? vnTime(o.closedAt) : ""}${o.closedBy === "customer" ? " (khách huỷ)" : ""}${o.note ? " · " + o.note : ""}`;
      const acts = o.status === "paid" ? null : h("div.adm-acts", null,
        h("button.btn.sm", { type: "button", onclick: () => markPaid(o) }, "Đã nhận tiền"),
        o.status === "pending" ? h("button.linkish", { type: "button", onclick: () => cancelOrder(o) }, "Huỷ đơn") : null);
      return h("tr", { class: o.status === "cancelled" ? "off" : false },
        h("td", null, h("b.num", { text: o.code }), h("small", { text: vnTime(o.createdAt) })),
        h("td", null, h("b", { text: o.customer.name }), h("small", { text: o.customer.email })),
        h("td", null, h("ul.adm-items", null, o.items.map(i => h("li", { text: i.title })))),
        h("td.num", { text: vnd(o.amount) }),
        h("td", { text: status }),
        h("td", null, acts));
    })))));
}
$("oq").addEventListener("input", () => { clearTimeout(orderTimer); orderTimer = setTimeout(loadOrders, 250); });
$("ostatus").addEventListener("change", loadOrders);

async function markPaid(o){
  const list = o.items.map(i => "• " + i.title).join("\n");
  const note = prompt(`Xác nhận đã nhận ${vnd(o.amount)}, nội dung ${o.code}, của ${o.customer.name} (${o.customer.email})?\n\nKhách sẽ có ngay:\n${list}\n\nGhi chú nếu cần (ví dụ ngày nhận tiền), rồi bấm OK.`, "");
  if(note === null) return;
  const { ok, data } = await api("/api/admin/order-paid", { code: o.code, note });
  if(!ok){ toast(data.error || "Chưa xác nhận được."); loadOrders(); return; }
  toast(data.granted === data.total ? `Đã cấp ${data.granted} sản phẩm cho khách.` : `Đã cấp ${data.granted}/${data.total} sản phẩm; khách đã có sẵn phần còn lại.`);
  loadOrders(); loadPeople(); if(current === o.customer.id) openCustomer(current);
}

async function cancelOrder(o){
  const reason = prompt(`Huỷ đơn ${o.code} (${vnd(o.amount)}) của ${o.customer.email}?\nGhi lý do (không bắt buộc), rồi bấm OK. Đơn vẫn được giữ làm lịch sử; nếu sau đó tiền về, bạn vẫn bấm Đã nhận tiền được.`, "");
  if(reason === null) return;
  const { ok, data } = await api("/api/admin/order-cancel", { code: o.code, reason });
  if(!ok){ toast(data.error || "Chưa huỷ được."); loadOrders(); return; }
  toast("Đã huỷ đơn."); loadOrders();
}

/* ---------- danh sách khách ---------- */
async function loadPeople(){
  const q = $("q").value.trim();
  const { ok, data } = await api("/api/admin/customers" + (q ? "?q=" + encodeURIComponent(q) : ""));
  const ul = $("people"); ul.replaceChildren();
  if(!ok){ ul.append(h("li.adm-msg", { text: data.error || "Chưa tải được danh sách." })); return; }
  $("count").textContent = `· ${data.total}`;
  if(!data.customers.length){ ul.append(h("li.adm-msg", { text: q ? "Không có khách khớp từ khoá." : "Chưa có khách nào tạo tài khoản." })); return; }
  for(const c of data.customers){
    ul.append(h("li", null, h("button", {
      type: "button", "aria-current": current === c.id ? "true" : false, "data-id": c.id,
      onclick: () => openCustomer(c.id),
    }, h("span.n", { text: c.name }), h("span.e", { text: c.email }),
       h("span.k.num", { text: `${c.active} sản phẩm · từ ${vnDate(c.createdAt)}` }))));
  }
}
$("q").addEventListener("input", () => { clearTimeout(searchTimer); searchTimer = setTimeout(loadPeople, 250); });

/* ---------- một khách ---------- */
async function openCustomer(id){
  current = id;
  $("people").querySelectorAll("button").forEach(b => b.toggleAttribute("aria-current", +b.dataset.id === id));
  const box = $("detail");
  const { ok, data } = await api("/api/admin/customer?id=" + id);
  if(!ok){ box.replaceChildren(h("p.adm-msg", { text: data.error || "Chưa tải được." })); return; }
  const c = data.customer;
  const active = new Set(data.purchases.filter(p => !p.revokedAt).map(p => p.itemId));

  box.replaceChildren(
    h("header.adm-head", null,
      h("div", null, h("h2", { text: c.name }), h("p.adm-sub", { text: `${c.email} · tạo tài khoản ${vnDate(c.createdAt)}` }))),

    h("section.adm-card", null,
      h("h3.caps", { text: "Sản phẩm của khách" }),
      data.purchases.length ? purchaseTable(data.purchases, active) : h("p.adm-msg", { text: "Khách chưa có sản phẩm nào." })),

    h("section.adm-card", null,
      h("h3.caps", { text: "Cấp sản phẩm" }),
      grantForm(c.id, active)),

    h("section.adm-card", null,
      h("h3.caps", { text: "Khách quên mật khẩu" }),
      h("p.adm-note", { text: "Tạo link đặt lại rồi gửi cho khách qua Zalo. Khách tự đặt mật khẩu mới, bạn không cần biết mật khẩu. Tài khoản và sản phẩm giữ nguyên. Link dùng được một lần, hết hạn sau 24 giờ; tạo link mới thì link cũ hết tác dụng." }),
      data.resetLinkUntil ? h("p.adm-note", { text: `Đang có một link chưa dùng, hết hạn lúc ${vnTime(data.resetLinkUntil)}.` }) : null,
      h("div.adm-reset", { id: "resetOut" }),
      h("button.btn.sm.line", { type: "button", onclick: () => makeResetLink(c.id) }, "Tạo link đặt lại mật khẩu")),

    data.log.length ? h("section.adm-card", null,
      h("h3.caps", { text: "Nhật ký" }),
      h("ul.adm-log", null, data.log.map(l => h("li", null,
        h("span.num", { text: vnTime(l.at) }),
        h("span", { text: `${ACTIONS[l.action] || l.action}${l.detail ? ": " + l.detail : ""}` }))))) : null,
  );
  if(matchMedia("(max-width: 900px)").matches) box.scrollIntoView({ block: "start" });
}

function purchaseTable(list, active){
  return h("div.adm-table", null, h("table", null,
    h("thead", null, h("tr", null, ["Sản phẩm", "Cách có", "Ngày cấp", "Trạng thái", ""].map(t => h("th", { text: t })))),
    h("tbody", null, list.map(p => {
      const how = [methods[p.method] || p.method, p.amount != null ? vnd(p.amount) : null, p.note || null].filter(Boolean).join(" · ");
      const status = p.revokedAt ? `Đã thu hồi ${vnDate(p.revokedAt)}${p.revokeReason ? ": " + p.revokeReason : ""}` : "Đang có";
      let action = null;
      if(!p.revokedAt) action = h("button.linkish", { type: "button", onclick: () => revoke(p) }, "Thu hồi");
      else if(!active.has(p.itemId)) action = h("button.linkish", { type: "button", onclick: () => regrant(p) }, "Cấp lại");
      return h("tr", { class: p.revokedAt ? "off" : false },
        h("td", null, h("b", { text: p.title }), h("small", { text: p.kind === "course" ? "Khoá học" : "Tài liệu" })),
        h("td", { text: how }),
        h("td.num", { text: vnDate(p.grantedAt) }),
        h("td", { text: status }),
        h("td", null, action));
    }))));
}

function grantForm(userId, active){
  const sel = h("select", { id: "gr-item", required: true },
    h("option", { value: "", text: "Chọn tài liệu hoặc khoá học" }),
    h("optgroup", { label: "Tài liệu" }, catalog.filter(i => i.kind === "doc").map(i => h("option", { value: i.id, disabled: active.has(i.id), text: `${i.title}${active.has(i.id) ? " (đang có)" : ""}` }))),
    h("optgroup", { label: "Khoá học" }, catalog.filter(i => i.kind === "course").map(i => h("option", { value: i.id, disabled: active.has(i.id), text: `${i.title}${active.has(i.id) ? " (đang có)" : ""}` }))));
  const how = h("select", { id: "gr-method" }, Object.entries(methods).map(([k, v]) => h("option", { value: k, text: v })));
  const amount = h("input", { id: "gr-amount", type: "number", min: "0", step: "1000", inputmode: "numeric", placeholder: "Để trống nếu không thu tiền" });
  const note = h("input", { id: "gr-note", type: "text", maxlength: "200", placeholder: "Ví dụ: mã chuyển khoản, ngày nhận tiền" });
  const st = h("p.form-status", { role: "alert" });
  sel.addEventListener("change", () => { const it = catalog.find(i => i.id === sel.value); if(it && it.price && !amount.value) amount.value = it.price; });

  const form = h("form.contact.adm-form", { novalidate: true },
    h("div.field.wide", null, h("label", { for: "gr-item", text: "Sản phẩm" }), sel),
    h("div.field", null, h("label", { for: "gr-method", text: "Khách có bằng cách" }), how),
    h("div.field", null, h("label", { for: "gr-amount", text: "Số tiền đã nhận (₫)" }), amount),
    h("div.field.wide", null, h("label", { for: "gr-note", text: "Ghi chú" }), note),
    st,
    h("button.btn.sm", { type: "submit" }, "Cấp cho khách"));
  form.addEventListener("submit", async e => {
    e.preventDefault();
    if(!sel.value){ st.textContent = "Vui lòng chọn sản phẩm."; st.className = "form-status err"; sel.focus(); return; }
    const { ok, data } = await api("/api/admin/grant", { userId, itemId: sel.value, method: how.value, amount: amount.value === "" ? null : Number(amount.value), note: note.value });
    if(!ok){ st.textContent = data.error || "Chưa cấp được."; st.className = "form-status err"; return; }
    toast("Đã cấp sản phẩm cho khách."); openCustomer(userId); loadPeople();
  });
  return form;
}

async function revoke(p){
  const reason = prompt(`Thu hồi "${p.title}" của khách?\nGhi lý do (không bắt buộc), rồi bấm OK. Dòng này vẫn được giữ làm lịch sử và có thể cấp lại.`, "");
  if(reason === null) return;
  const { ok, data } = await api("/api/admin/revoke", { purchaseId: p.id, reason });
  if(!ok){ toast(data.error || "Chưa thu hồi được."); return; }
  toast("Đã thu hồi."); openCustomer(current); loadPeople();
}

async function regrant(p){
  const { ok, data } = await api("/api/admin/grant", { userId: current, itemId: p.itemId, method: "regrant", amount: null, note: "" });
  if(!ok){ toast(data.error || "Chưa cấp lại được."); return; }
  toast("Đã cấp lại."); openCustomer(current); loadPeople();
}

async function makeResetLink(userId){
  const { ok, data } = await api("/api/admin/reset-link", { userId });
  const out = $("resetOut");
  if(!ok){ out.replaceChildren(h("p.form-status.err", { text: data.error || "Chưa tạo được link." })); return; }
  const input = h("input", { type: "text", readonly: true, value: data.link, "aria-label": "Link đặt lại mật khẩu" });
  out.replaceChildren(
    h("div.adm-copy", null, input,
      h("button.btn.sm", { type: "button", onclick: async () => {
        try{ await navigator.clipboard.writeText(data.link); toast("Đã chép link."); }
        catch{ input.select(); toast("Bấm giữ ô link để chép."); }
      } }, "Chép link")),
    h("p.adm-note", { text: `Link hết hạn lúc ${vnTime(data.expiresAt)}. Chỉ gửi cho đúng khách này.` }));
  input.focus(); input.select();
}

/* ---------- bộ tài liệu tải về (kho riêng R2) ---------- */
let maxBytes = 95 * 1024 * 1024;
async function loadFiles(){
  const box = $("filesBody");
  let res;
  try{ res = await api("/api/admin/bundles"); }catch{ return; }
  const { ok, data } = res;
  if(!ok){ box.replaceChildren(h("p.adm-msg", { text: data.error || "Chưa tải được danh sách file." })); return; }
  if(!data.enabled){ box.replaceChildren(h("p.adm-msg", { text: "Kho riêng R2 chưa được gắn vào trang này, nên chưa tải file lên được." })); return; }
  maxBytes = data.maxBytes || maxBytes;
  const rows = data.items.map(it => {
    const st = h("span.st", { role: "status" });
    const input = h("input", { type: "file", accept: ".zip,application/zip", hidden: true, "aria-label": `Chọn file .zip cho ${it.title}` });
    const btn = h("button.btn.sm.line", { type: "button", onclick: () => input.click() }, it.file ? "Thay file" : "Tải lên");
    input.addEventListener("change", () => { const f = input.files[0]; input.value = ""; if(f) upload(it, f, btn, st); });
    return h("tr", null,
      h("td", null, h("b", { text: it.title }), h("small", { text: `${it.kind === "course" ? "Khoá học" : "Tài liệu"} · ${it.id}` })),
      h("td.f", null, it.file
        ? [h("b", { text: it.file.name }), h("br"), `${mb(it.file.size)} · tải lên ${vnTime(it.file.uploadedAt)}`]
        : h("span.none", { text: "Chưa có file" })),
      h("td.act", null, btn, input, st));
  });
  box.replaceChildren(h("div.adm-table", null, h("table", null,
    h("thead", null, h("tr", null, ["Sản phẩm", "File khách tải về", ""].map(t => h("th", { text: t })))),
    h("tbody", null, rows))));
}

function upload(it, file, btn, st){
  const say = (t, k) => { st.textContent = t; st.className = "st" + (k ? " " + k : ""); };
  if(!/\.zip$/i.test(file.name)) return say("Chỉ nhận file .zip.", "err");
  if(file.size > maxBytes) return say(`File ${mb(file.size)}, quá giới hạn ${mb(maxBytes)}.`, "err");
  if(it.file && !confirm(`Thay file "${it.file.name}" của "${it.title}" bằng "${file.name}"?\nKhách đang có sản phẩm này sẽ tải về file mới.`)) return;
  btn.disabled = true; say("Đang tải lên… 0%");
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `/api/admin/bundle?item=${encodeURIComponent(it.id)}`);
  xhr.setRequestHeader("Content-Type", "application/zip");
  xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
  xhr.responseType = "json";
  xhr.upload.onprogress = e => { if(e.lengthComputable) say(`Đang tải lên… ${Math.round(e.loaded / e.total * 100)}%`); };
  xhr.onload = () => {
    btn.disabled = false;
    const j = xhr.response || {};
    if(xhr.status === 401 && j.reauth){ showGate(j.error); return; }
    if(xhr.status < 200 || xhr.status >= 300 || j.ok === false){ say(j.error || "Chưa tải lên được. Vui lòng thử lại.", "err"); return; }
    toast(`Đã lưu bộ tài liệu cho "${it.title}".`); loadFiles();
  };
  xhr.onerror = () => { btn.disabled = false; say("Không kết nối được. Vui lòng thử lại.", "err"); };
  xhr.send(file);
}

/* ---------- nhạc và video ở sảnh ---------- */
let trackMax = 500 * 1024 * 1024, trackBusy = false;
async function loadTracks(){
  const box = $("tracksBody");
  let res;
  try{ res = await api("/api/admin/tracks"); }catch{ return; }
  const { ok, data } = res;
  if(!ok){ box.replaceChildren(h("p.adm-msg", { text: data.error || "Chưa tải được danh sách bài." })); return; }
  $("trackAdd").disabled = !data.enabled || trackBusy;
  trackMax = data.maxBytes || trackMax;
  const list = data.tracks;
  $("tracksCount").textContent = list.length ? `· ${list.length} bài, ${mb(list.reduce((s, x) => s + x.size, 0))}` : "";
  if(!list.length){ box.replaceChildren(h("p.adm-msg", { text: "Chưa có bài nào. Khi chưa có bài, khách bấm vào loa sẽ không có gì xảy ra." })); return; }
  const act = (path, body, done) => async () => {
    let r;
    try{ r = await api(path, body); }catch(e){ if(e.message !== "reauth") toast("Không kết nối được. Vui lòng thử lại."); return; }
    if(!r.ok) toast(r.data.error || "Chưa làm được. Vui lòng thử lại."); else if(done) toast(done);
    loadTracks();
  };
  box.replaceChildren(h("div.adm-table", null, h("table", null,
    h("thead", null, h("tr", null, ["Thứ tự", "Bài", ""].map(x => h("th", { text: x })))),
    h("tbody", null, list.map((x, i) => h("tr", null,
      h("td", null, h("div.adm-order", null, h("span.num", { text: String(i + 1) }),
        h("button", { type: "button", "aria-label": `Đưa "${x.title}" lên`, disabled: i === 0, onclick: act("/api/admin/track-move", { id: x.id, dir: -1 }) }, "▲"),
        h("button", { type: "button", "aria-label": `Đưa "${x.title}" xuống`, disabled: i === list.length - 1, onclick: act("/api/admin/track-move", { id: x.id, dir: 1 }) }, "▼"))),
      h("td.f", null, h("b", { text: x.title }), `${x.kind === "video" ? "Video" : "Nhạc"} · ${x.name} · ${mb(x.size)}`),
      h("td", null, h("div.adm-acts", null,
        h("a.linkish", { href: `/api/tracks/${x.id}`, target: "_blank", rel: "noopener" }, x.kind === "video" ? "Xem thử" : "Nghe thử"),
        h("button.linkish", { type: "button", onclick: () => {
          const title = prompt("Tên bài hiện cho khách:", x.title);
          if(title !== null && title.trim() !== x.title) act("/api/admin/track-rename", { id: x.id, title }, "Đã đổi tên.")();
        } }, "Đổi tên"),
        h("button.linkish", { type: "button", onclick: () => {
          if(confirm(`Xoá "${x.title}"? File cũng bị xoá khỏi kho, muốn dùng lại phải tải lên lần nữa.`)) act("/api/admin/track-delete", { id: x.id }, "Đã xoá.")();
        } }, "Xoá")))))))));
}

// Thử mở file ngay trên máy trước khi tải lên: trình duyệt này không phát được thì khách cũng dễ gặp lỗi.
function playable(file){
  return new Promise(done => {
    const v = document.createElement("video"), url = URL.createObjectURL(file);
    const end = ok => { clearTimeout(timer); v.removeAttribute("src"); URL.revokeObjectURL(url); done(ok); };
    const timer = setTimeout(() => end(true), 8000);
    v.preload = "metadata"; v.onloadedmetadata = () => end(true); v.onerror = () => end(false);
    v.src = url;
  });
}

function sendPart(url, blob, onprogress){
  return new Promise((done, stop) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url); xhr.responseType = "json";
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = e => onprogress(e.loaded);
    xhr.onload = () => xhr.status === 200 && xhr.response && xhr.response.ok ? done(xhr.response.part) : stop(new Error((xhr.response && xhr.response.error) || "Chưa tải lên được."));
    xhr.onerror = () => stop(new Error("Không kết nối được."));
    xhr.send(blob);
  });
}

async function uploadTrack(file, say){
  const must = async (path, body) => { const r = await api(path, body); if(!r.ok) throw new Error(r.data.error || "Chưa tải lên được."); return r.data; };
  if(file.size > trackMax) throw new Error(`File ${mb(file.size)}, quá giới hạn ${mb(trackMax)}.`);
  say("đang kiểm tra…");
  if(!await playable(file)) throw new Error("Trình duyệt không phát được file này. Với video, hãy đổi sang MP4 (H.264) rồi tải lại.");
  const { key, upload, partSize } = await must("/api/admin/track-start", { name: file.name, size: file.size });
  try{
    const parts = [];
    for(let from = 0, n = 1; from < file.size; from += partSize, n++){
      const blob = file.slice(from, from + partSize), url = `/api/admin/track-part?${new URLSearchParams({ key, upload, n })}`;
      // Mạng điện thoại hay chập chờn: mỗi phần được thử tối đa 3 lần, không phải tải lại từ đầu.
      for(let tries = 1; ; tries++){
        try{ parts.push(await sendPart(url, blob, sent => say(`đang tải lên… ${Math.min(99, Math.round((from + sent) / file.size * 100))}%`))); break; }
        catch(e){ if(tries >= 3) throw e; await new Promise(r => setTimeout(r, 1500 * tries)); }
      }
    }
    say("đang lưu…");
    const title = [...file.name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim()].slice(0, 120).join("") || "Không tên";
    await must("/api/admin/track-finish", { key, upload, parts, name: file.name, title });
  }catch(e){ api("/api/admin/track-cancel", { key, upload }).catch(() => {}); throw e; }
}

$("trackAdd").addEventListener("click", () => $("trackFile").click());
$("trackFile").addEventListener("change", async () => {
  const files = [...$("trackFile").files]; $("trackFile").value = "";
  if(!files.length || trackBusy) return;
  const st = $("trackState"), failed = [];
  trackBusy = true; $("trackAdd").disabled = true; st.className = "st";
  for(const [i, f] of files.entries()){
    const head = files.length > 1 ? `${i + 1}/${files.length} · ` : "";
    try{ await uploadTrack(f, x => { st.textContent = `${head}${f.name}: ${x}`; }); }
    catch(e){ if(e.message === "reauth"){ trackBusy = false; return; } failed.push(`${f.name}: ${e.message}`); }
    await loadTracks();
  }
  trackBusy = false; $("trackAdd").disabled = false;
  st.textContent = failed.join("\n"); st.className = failed.length ? "st err" : "st";
  if(failed.length < files.length) toast(`Đã thêm ${files.length - failed.length} bài.`);
});
window.addEventListener("beforeunload", e => { if(trackBusy) e.preventDefault(); });

/* ---------- trò chuyện trực tiếp với khách ---------- */
// Hỏi danh sách mỗi 8 giây, cuộc đang mở mỗi 4 giây, chỉ khi thẻ trình duyệt đang hiện.
const CHAT_LIST_MS = 8000, CHAT_OPEN_MS = 4000;
const chat = { on: false, status: "open", id: null, lastId: 0, listTimer: null, openTimer: null, sending: false, unread: 0 };
const BASE_TITLE = document.title;

function chatStart(){
  if(chat.on) return;
  chat.on = true;
  const m = /^#tro-chuyen-(\d+)$/.exec(location.hash);
  loadChats().then(() => { if(m) openChat(Number(m[1])); });
}
function chatStop(){
  chat.on = false; clearTimeout(chat.listTimer); clearTimeout(chat.openTimer);
  $("tro-chuyen").hidden = true; document.title = BASE_TITLE;
}
document.addEventListener("visibilitychange", () => {
  if(!chat.on) return;
  if(document.hidden){ clearTimeout(chat.listTimer); clearTimeout(chat.openTimer); return; }
  loadChats(); if(chat.id) pollChat();
});

function setTab(status){
  chat.status = status;
  $("tabOpen").setAttribute("aria-selected", String(status === "open"));
  $("tabClosed").setAttribute("aria-selected", String(status === "closed"));
  loadChats();
}
$("tabOpen").addEventListener("click", () => setTab("open"));
$("tabClosed").addEventListener("click", () => setTab("closed"));

async function loadChats(){
  clearTimeout(chat.listTimer);
  if(!chat.on || document.hidden) return;
  try{
    const { ok, data } = await api(`/api/admin/chats?status=${chat.status}`);
    if(ok) renderChats(data);
  }catch(e){ if(e.message === "reauth") return; }
  if(chat.on) chat.listTimer = setTimeout(loadChats, CHAT_LIST_MS);
}

function renderChats(data){
  const t = data.totals || {};
  chat.unread = t.unread || 0;
  $("chatCount").textContent = `${t.open || 0} đang mở${chat.unread ? ` · ${chat.unread} tin chưa đọc` : ""}`;
  document.title = chat.unread ? `(${chat.unread}) ${BASE_TITLE}` : BASE_TITLE;
  $("tabClosed").textContent = `Đã đóng${t.closed ? ` (${t.closed})` : ""}`;
  const ul = $("convs");
  if(!data.chats.length){
    ul.replaceChildren(h("li.adm-msg", { text: chat.status === "open" ? "Chưa có khách nào nhắn." : "Chưa có cuộc trò chuyện nào đã đóng." }));
    return;
  }
  ul.replaceChildren(...data.chats.map(c => h("li", null,
    h("button", { type: "button", "aria-current": c.id === chat.id ? "true" : null, onclick: () => openChat(c.id) },
      h("span.n", null, c.name, c.unread ? h("span.adm-badge.num", { text: String(c.unread), "aria-label": `${c.unread} tin chưa đọc` }) : null),
      h("span.e", { text: (c.lastFrom === "owner" ? "Bạn: " : "") + c.preview }),
      h("span.k", { text: `${vnTime(c.lastAt)}${c.accountEmail ? " · có tài khoản" : ""}${c.contact ? " · " + c.contact : ""}` }),
    ))));
}

async function openChat(id){
  chat.id = id; chat.lastId = 0; clearTimeout(chat.openTimer);
  history.replaceState(null, "", `#tro-chuyen-${id}`);
  document.querySelectorAll("#convs button").forEach(b => b.toggleAttribute("aria-current", false));
  const box = $("thread");
  box.replaceChildren(h("p.adm-msg", { text: "Đang tải…" }));
  let res;
  try{ res = await api(`/api/admin/chat?id=${id}`); }catch(e){ return; }
  if(chat.id !== id) return;
  if(!res.ok){ box.replaceChildren(h("p.adm-msg", { text: res.data.error || "Không mở được cuộc trò chuyện." })); return; }
  const c = res.data.chat;
  const who = [c.contact, c.account ? `Tài khoản: ${c.account.email}` : "Khách vãng lai (chưa đăng nhập)", `Bắt đầu ${vnTime(c.createdAt)}`].filter(Boolean).join(" · ");
  const log = h("div.adm-log-chat", { id: "chatLog", role: "log", "aria-live": "polite" });
  const ta = h("textarea", { id: "chatReply", rows: "3", maxlength: "1000", placeholder: "Nhập câu trả lời… (Enter để gửi, Shift + Enter để xuống dòng)", "aria-label": "Câu trả lời" });
  const st = h("p.form-status", { role: "status" });
  const closeBtn = h("button.btn.sm.line", { type: "button", id: "chatCloseBtn", text: c.closed ? "Mở lại cuộc trò chuyện" : "Đóng cuộc trò chuyện", onclick: () => toggleClosed(c) });
  const fileIn = h("input", { type: "file", multiple: true, hidden: true, accept: ACCEPT });
  const attachBtn = h("button.btn.sm.line", { type: "button", id: "chatAttach", text: "Gửi ảnh / tệp", title: TYPE_HELP, onclick: () => fileIn.click() });
  fileIn.addEventListener("change", () => { const fl = [...fileIn.files]; fileIn.value = ""; sendFiles(fl, st); });
  const form = h("form.adm-reply", { onsubmit: e => { e.preventDefault(); sendReply(ta, st); } },
    ta, h("div.adm-reply-row", null, h("div.adm-reply-l", null, h("button.btn.sm", { type: "submit", text: "Gửi trả lời" }), attachBtn, fileIn), closeBtn), st);
  ta.addEventListener("keydown", e => { if(e.key === "Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); sendReply(ta, st); } });
  ta.addEventListener("paste", e => { const fl = e.clipboardData && [...e.clipboardData.files]; if(fl && fl.length){ e.preventDefault(); sendFiles(fl, st); } });
  log.addEventListener("dragover", e => { if(e.dataTransfer && [...e.dataTransfer.types].includes("Files")){ e.preventDefault(); log.classList.add("drop"); } });
  log.addEventListener("dragleave", e => { if(!log.contains(e.relatedTarget)) log.classList.remove("drop"); });
  log.addEventListener("drop", e => { log.classList.remove("drop"); if(e.dataTransfer && e.dataTransfer.files.length){ e.preventDefault(); sendFiles(e.dataTransfer.files, st); } });
  box.replaceChildren(
    h("div.adm-head", null, h("h2", { text: c.name }), h("p.adm-sub", { text: who })),
    log, h("p.adm-seen", { id: "chatSeen" }), form,
  );
  chat.customerReadId = c.customerReadId; chat.lastOwnerId = 0;
  trackOwner(res.data.messages);
  addChatMessages(res.data.messages);
  ta.focus();
  loadChats();
  chat.openTimer = setTimeout(pollChat, CHAT_OPEN_MS);
}

function addChatMessages(list){
  const log = $("chatLog");
  if(!log) return;
  for(const m of list){
    if(m.id <= chat.lastId) continue;
    log.append(h(`div.adm-bubble.${m.from === "owner" ? "me" : "them"}`, null,
      m.file ? chatFileEl(m.file, log) : h("p", { text: m.body }),
      h("span", { text: `${m.from === "owner" ? "Bạn" : "Khách"} · ${vnTime(m.at)}` })));
    chat.lastId = m.id;
  }
  if(list.length) log.scrollTop = log.scrollHeight;
  const seen = $("chatSeen");
  if(seen) seen.textContent = chat.lastOwnerId && chat.customerReadId >= chat.lastOwnerId ? "Khách đã xem tin của bạn." : "";
}

async function pollChat(){
  clearTimeout(chat.openTimer);
  if(!chat.on || !chat.id || document.hidden) return;
  const id = chat.id;
  try{
    const { ok, data } = await api(`/api/admin/chat?id=${id}&after=${chat.lastId}`);
    if(ok && chat.id === id){
      chat.customerReadId = data.chat.customerReadId;
      trackOwner(data.messages);
      addChatMessages(data.messages);
    }
  }catch(e){ if(e.message === "reauth") return; }
  if(chat.on && chat.id === id) chat.openTimer = setTimeout(pollChat, CHAT_OPEN_MS);
}
function trackOwner(list){ for(const m of list) if(m.from === "owner") chat.lastOwnerId = Math.max(chat.lastOwnerId || 0, m.id); }

async function sendReply(ta, st){
  const message = ta.value.trim();
  if(!message || chat.sending) return;
  chat.sending = true; st.textContent = ""; st.className = "form-status";
  try{
    const { ok, data } = await api("/api/admin/chat-reply", { id: chat.id, message });
    if(!ok){ st.textContent = data.error || "Chưa gửi được."; st.className = "form-status err"; return; }
    ta.value = "";
    trackOwner([data.message]);
    addChatMessages([data.message]);
    loadChats();
  }catch(e){ if(e.message !== "reauth"){ st.textContent = "Không kết nối được. Vui lòng thử lại."; st.className = "form-status err"; } }
  finally{ chat.sending = false; ta.focus(); }
}

// Ảnh hiện ngay (bấm để mở cỡ thật ở thẻ mới), tệp khác là link tải về. Đường dẫn chỉ chủ trang mở được.
function chatFileEl(f, log){
  const src = `/api/admin/chat-file?id=${f.id}`;
  if(f.expired || (f.expiresAt && f.expiresAt <= Date.now()))
    return h("p.adm-gone", { text: `${f.image ? "Ảnh" : "Tệp"} ${f.name}: ${EXPIRED_TEXT.toLowerCase()}` });
  const keep = keepText(f.expiresAt);
  if(f.image){
    const img = h("img", { src, alt: f.name, loading: "lazy", decoding: "async" });
    img.addEventListener("load", () => { if(log.scrollHeight - log.scrollTop - log.clientHeight < 300) log.scrollTop = log.scrollHeight; });
    img.addEventListener("error", () => { const g = img.closest(".adm-att"); if(g) g.replaceWith(h("p.adm-gone", { text: `Ảnh ${f.name}: không mở được (có thể đã hết hạn)` })); });
    // Xem ảnh to ngay trong trang (cả trong app Bili_Acoustics), không mở thẻ mới.
    return h("div.adm-att", null,
      h("button.adm-img", { type: "button", title: "Xem ảnh to", onclick: () => viewImage(f, src) }, img),
      h("a.adm-dl", { href: `${src}&dl=1`, download: f.name, text: `Tải ảnh về · ${mb(f.size)} · ${keep}` }));
  }
  return h("a.adm-file", { href: `${src}&dl=1`, download: f.name, title: "Tải tệp về máy" },
    h("b", { text: f.name }), h("small", { text: `${mb(f.size)} · Tải về · ${keep}` }));
}

let viewer = null;
function viewImage(f, src){
  if(!viewer){
    const img = h("img", { alt: "" });
    const dl = h("a.btn.sm", { text: "Tải về" });
    const close = h("button.btn.sm.line", { type: "button", text: "Đóng", onclick: () => { viewer.hidden = true; } });
    viewer = h("div.cb-view", { role: "dialog", "aria-label": "Xem ảnh" }, img, h("div.cb-view-acts", null, dl, close));
    viewer.hidden = true;
    viewer.addEventListener("click", e => { if(e.target === viewer) viewer.hidden = true; });
    document.addEventListener("keydown", e => { if(e.key === "Escape" && !viewer.hidden){ viewer.hidden = true; e.stopPropagation(); } }, true);
    viewer._img = img; viewer._dl = dl; viewer._close = close;
    document.body.append(viewer);
  }
  viewer._img.alt = f.name; viewer._img.src = src;
  viewer._dl.href = `${src}&dl=1`; viewer._dl.setAttribute("download", f.name);
  viewer.hidden = false;
  viewer._close.focus({ preventScroll: true });
}

// Gửi ảnh / tệp cho khách, lần lượt từng tệp, hiện phần trăm.
async function sendFiles(list, st){
  const files = [...list].slice(0, 10);
  if(!files.length || chat.sending || !chat.id) return;
  const id = chat.id, btn = $("chatAttach");
  chat.sending = true; if(btn) btn.disabled = true;
  st.textContent = ""; st.className = "form-status";
  let failed = "";
  try{
    for(const f of files){
      const ck = checkFile(f);
      if(ck.error){ failed = ck.error; continue; }
      const res = await new Promise(resolve => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/admin/chat-upload?id=${id}`);
        xhr.setRequestHeader("Accept", "application/json");
        xhr.setRequestHeader("X-File-Name", encodeURIComponent(ck.name));
        xhr.upload.addEventListener("progress", e => { if(e.lengthComputable) st.textContent = `Đang gửi ${ck.name}… ${Math.floor(e.loaded / e.total * 100)}%`; });
        xhr.addEventListener("load", () => { let j = {}; try{ j = JSON.parse(xhr.responseText); }catch{} resolve({ status: xhr.status, j }); });
        xhr.addEventListener("error", () => resolve({ status: 0, j: {} }));
        st.textContent = `Đang gửi ${ck.name}…`;
        xhr.send(f);
      });
      if(res.status === 401 && res.j.reauth){ showGate(res.j.error); return; }
      if(res.status >= 200 && res.status < 300 && res.j.ok){
        if(chat.id === id){ trackOwner([res.j.message]); addChatMessages([res.j.message]); }
      }else failed = res.j.error || (res.status ? `Chưa gửi được ${ck.name}.` : "Không kết nối được. Vui lòng thử lại.");
    }
  }finally{
    chat.sending = false; if(btn) btn.disabled = false;
    st.textContent = failed; st.className = failed ? "form-status err" : "form-status";
    loadChats();
  }
}

async function toggleClosed(c){
  const closed = !c.closed;
  try{
    const { ok, data } = await api("/api/admin/chat-close", { id: c.id, closed });
    if(!ok){ toast(data.error || "Chưa làm được."); return; }
    c.closed = closed;
    $("chatCloseBtn").textContent = closed ? "Mở lại cuộc trò chuyện" : "Đóng cuộc trò chuyện";
    toast(closed ? "Đã đóng. Khách nhắn tiếp thì cuộc trò chuyện tự mở lại." : "Đã mở lại cuộc trò chuyện.");
    loadChats();
  }catch{}
}

/* ---------- app Bili_Acoustics trên điện thoại: cài lên màn hình chính + thông báo đẩy ---------- */
// Service worker public/quan-ly/sw.js (phạm vi /quan-ly/). Worker gửi thông báo khi khách nhắn (worker/push.js).
const pushOK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installEvt = null, swReg = null;

if("serviceWorker" in navigator){
  navigator.serviceWorker.register("/quan-ly/sw.js", { scope: "/quan-ly/" }).then(r => { swReg = r; }).catch(() => {});
  navigator.serviceWorker.addEventListener("message", e => {
    const d = e.data || {};
    if(!chat.on) return;
    if(d.type === "push"){ loadChats(); if(chat.id) pollChat(); }
    if(d.type === "open") openFromUrl(d.url);
  });
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; if(!$("appPanel").hidden) appPanel(); });
window.addEventListener("appinstalled", () => { installEvt = null; toast("Đã cài app Bili_Acoustics."); appPanel(); });
window.addEventListener("hashchange", () => openFromUrl(location.href));

function openFromUrl(u){
  const m = /#tro-chuyen-(\d+)$/.exec(u || "");
  if(!chat.on) return;
  $("tro-chuyen").scrollIntoView({ block: "start" });
  if(m) openChat(Number(m[1]));
}

function deviceLabel(){
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? "Android" : isIOS ? "iPhone/iPad" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : "Máy khác";
  return `${os}${standalone() ? " · app" : " · trình duyệt"}`;
}

const keyBytes = k => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((k.length + 3) % 4)), c => c.charCodeAt(0));
const sameKey = (buf, k) => { if(!buf) return false; const a = new Uint8Array(buf), b = keyBytes(k); return a.length === b.length && a.every((x, i) => x === b[i]); };

async function currentSub(){
  if(!pushOK) return null;
  const reg = swReg || await navigator.serviceWorker.getRegistration("/quan-ly/");
  return reg ? reg.pushManager.getSubscription() : null;
}

function show(ids){ for(const id of ["appInstall", "pushOn", "pushTest", "pushOff"]) $(id).hidden = !ids.includes(id); }

async function appPanel(){
  $("appPanel").hidden = false;
  const say = t => { $("appState").textContent = t; };
  const btns = [];
  if(installEvt && !standalone()) btns.push("appInstall");
  if(!pushOK){
    say(isIOS && !standalone()
      ? "Trên iPhone: mở trang này bằng Safari, bấm Chia sẻ → Thêm vào MH chính, rồi bật thông báo trong app."
      : "Trình duyệt này không nhận được thông báo đẩy. Trên Android, hãy mở trang này bằng Chrome.");
    show(btns); return;
  }
  let info = null;
  try{ const r = await api("/api/admin/push"); if(r.ok) info = r.data; }catch{ return; }
  const sub = await currentSub().catch(() => null);
  if(Notification.permission === "denied"){
    say("Bạn đã chặn thông báo cho trang này. Mở cài đặt thông báo của app (hoặc của Chrome) để cho phép lại.");
    show(btns); return;
  }
  if(sub && info && Notification.permission === "granted"){
    // Giữ máy chủ đồng bộ: gửi lại thông tin máy này (không tạo trùng).
    if(!sameKey(sub.options && sub.options.applicationServerKey, info.publicKey)){ await sub.unsubscribe().catch(() => {}); return appPanel(); }
    await api("/api/admin/push-subscribe", { ...sub.toJSON(), label: deviceLabel() }).catch(() => {});
    say(`Máy này đang nhận thông báo khi khách nhắn.${info.devices > 1 ? ` Tổng ${info.devices} máy đang bật.` : ""}`);
    show([...btns, "pushTest", "pushOff"]); return;
  }
  say(standalone() || !installEvt
    ? "Bật thông báo để điện thoại báo ngay khi khách nhắn, kể cả lúc app đang đóng."
    : "Cài app lên màn hình chính, rồi mở app và bật thông báo.");
  show([...btns, "pushOn"]);
}

$("appInstall").addEventListener("click", async () => {
  if(!installEvt) return;
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice.catch(() => ({}));
  if(outcome === "accepted") installEvt = null;
  appPanel();
});

$("pushOn").addEventListener("click", async () => {
  const btn = $("pushOn"); btn.disabled = true;
  try{
    const perm = await Notification.requestPermission();
    if(perm !== "granted"){ toast("Chưa được phép hiện thông báo."); return appPanel(); }
    const r = await api("/api/admin/push");
    if(!r.ok){ toast(r.data.error || "Chưa bật được thông báo."); return; }
    const reg = swReg || await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if(sub && !sameKey(sub.options.applicationServerKey, r.data.publicKey)){ await sub.unsubscribe(); sub = null; }
    if(!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(r.data.publicKey) });
    const s = await api("/api/admin/push-subscribe", { ...sub.toJSON(), label: deviceLabel() });
    if(!s.ok){ toast(s.data.error || "Chưa bật được thông báo."); return; }
    toast("Đã bật thông báo trên máy này.");
    appPanel();
  }catch(e){
    if(e.message === "reauth") return;
    // AbortError = trình duyệt không đăng ký được với dịch vụ đẩy (trên Android: thiếu / tắt Google Play services).
    $("appState").textContent = e.name === "AbortError"
      ? "Chrome chưa đăng ký được với dịch vụ thông báo của Google. Kiểm tra máy đã có và đã bật Google Play services, đang có mạng, rồi thử lại."
      : "Chưa bật được thông báo. Kiểm tra mạng rồi thử lại.";
  }
  finally{ btn.disabled = false; }
});

$("pushTest").addEventListener("click", async () => {
  const btn = $("pushTest"); btn.disabled = true;
  try{
    const { ok, data } = await api("/api/admin/push-test", {});
    if(!ok) toast(data.error || "Chưa gửi được.");
    else toast(data.sent ? `Đã gửi tới ${data.sent} máy. Thông báo sẽ hiện trong vài giây.` : "Không gửi được tới máy nào. Hãy tắt rồi bật lại thông báo.");
  }catch{}
  finally{ btn.disabled = false; }
});

$("pushOff").addEventListener("click", async () => {
  const sub = await currentSub().catch(() => null);
  if(sub){
    await api("/api/admin/push-unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  toast("Đã tắt thông báo trên máy này.");
  appPanel();
});

start();
