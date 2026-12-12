// =========================================================================
// Bili Acoustic — trang quản lý khách (/quan-ly/), chỉ chủ trang dùng.
// Mọi quyền kiểm ở Worker (worker/admin.js): trang này không chứa dữ liệu, người không phải
// chủ trang mở ra chỉ thấy ô đăng nhập. Dữ liệu khách hiển thị bằng textContent, không chèn HTML.
// =========================================================================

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
  $("app").hidden = false; $("files").hidden = false; $("orders").hidden = false;
  loadOrders(); loadPeople(); loadFiles();
}

function showGate(note){
  $("loading").hidden = true; $("app").hidden = true; $("files").hidden = true; $("orders").hidden = true; $("gate").hidden = false;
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
  $("who").hidden = true; $("logout").hidden = true; $("files").hidden = true; $("orders").hidden = true; current = null;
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

start();
