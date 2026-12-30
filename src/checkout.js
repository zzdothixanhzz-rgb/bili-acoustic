// =========================================================================
// Bili Acoustic — thanh toán chuyển khoản.
// Bấm "Thanh toán" trong giỏ → (đăng nhập nếu chưa) → /api/auth/order tạo đơn ở Worker
// (worker/orders.js) → hộp #payBox hiện mã đơn, số tiền và mã QR VietQR.
// Giá và tài khoản nhận tiền do Worker trả về; trang không tự tính hay tự ghi số tài khoản.
// Chủ trang xác nhận đã nhận tiền ở /quan-ly/, sản phẩm hiện trong "Sản phẩm của bạn".
// =========================================================================

import qrcode from "qrcode-generator";
import { t, setText, vnd, onLang } from "./i18n.js";

export function initCheckout({ toast, account }){
  const $ = id => document.getElementById(id);
  const box = $("payBox"), st = box.querySelector(".form-status");
  let current = null, lastFocus = null, busy = false;

  async function post(path, body){
    const r = await fetch(path, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    let j = {};
    try{ j = await r.json(); }catch{}
    return { ok: r.ok && j.ok !== false, status: r.status, data: j };
  }

  // ids: mã sản phẩm trong giỏ. onCreated(order, skipped) chạy khi đơn đã tạo (để làm trống giỏ).
  async function start(ids, { onCreated, onError } = {}){
    if(busy || !ids.length) return;
    if(!account.getUser()){
      account.openFor("login", "Đăng nhập hoặc tạo tài khoản để thanh toán. Tài liệu bạn mua sẽ được ghi vào tài khoản này.", () => start(ids, { onCreated, onError }));
      return;
    }
    busy = true;
    try{
      const { ok, status, data } = await post("/api/auth/order", { items: ids });
      if(status === 401){
        account.openFor("login", data.error || "Bạn cần đăng nhập để thanh toán.", () => start(ids, { onCreated, onError }));
        return;
      }
      if(!ok){ onError && onError(data.error || "Chưa tạo được đơn. Vui lòng thử lại.", data); return; }
      onCreated && onCreated(data.order, data.skipped || []);
      open(data.order);
      if(data.reused) toast(t("Bạn đã có đơn chờ thanh toán cho đúng các món này, đây là mã QR của đơn đó."));
      else if(data.skipped && data.skipped.length) toast(t("Đã bỏ {n} món bạn đã có khỏi đơn.", { n: data.skipped.length }));
    }catch{
      onError && onError("Không kết nối được. Vui lòng kiểm tra mạng rồi thử lại.");
    }finally{ busy = false; }
  }

  function open(order){
    if(!order.pay){ toast(t("Đơn này không còn chờ thanh toán.")); return; }
    current = order;
    fill();
    st.textContent = ""; st.className = "form-status";
    lastFocus = document.activeElement;
    box.hidden = false; document.body.style.overflow = "hidden";
    box.querySelector(".pay-done").focus();
  }

  function fill(){
    const order = current, p = order.pay;
    $("payCode").textContent = order.code;
    $("payAmount").textContent = vnd(p.amount);
    $("payContent").textContent = p.content;
    $("payBank").textContent = p.bank;
    $("payAccount").textContent = p.account;
    $("payName").textContent = p.name;
    $("payItems").replaceChildren(...order.items.map(it => {
      const li = document.createElement("li");
      const name = document.createElement("span"); name.className = "t"; name.textContent = t(it.title);
      const m = document.createElement("span"); m.className = "p num"; m.textContent = vnd(it.price);
      li.append(name, m); return li;
    }));
    const qr = qrcode(0, "M");
    qr.addData(p.qr); qr.make();
    $("payQr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true, alt: t("Mã QR chuyển khoản {amount} cho đơn {code}", { amount: vnd(p.amount), code: order.code }) });
  }
  onLang(() => { if(current) fill(); });

  function close(){
    if(box.hidden) return;
    box.hidden = true; document.body.style.overflow = "";
    current = null;
    lastFocus && lastFocus.focus && lastFocus.focus();
  }

  box.addEventListener("click", async e => {
    if(e.target.closest("[data-pay-close]")){ close(); return; }
    if(e.target.closest(".pay-done")){
      close();
      toast(t("Cảm ơn bạn. Khi Bili Acoustic xác nhận đã nhận tiền, sản phẩm sẽ hiện trong Tài khoản của tôi."));
      return;
    }
    const cp = e.target.closest("[data-copy]");
    if(cp){
      const text = cp.dataset.copy === "amount" ? String(current.pay.amount) : $(cp.dataset.copy).textContent;
      try{ await navigator.clipboard.writeText(text); toast(t("Đã chép: {text}", { text })); }
      catch{ toast(t("Bấm giữ để chép: {text}", { text })); }
      return;
    }
    if(e.target.closest("#payCancel")){
      if(!current || !confirm(t("Huỷ đơn {code}? Nếu bạn đã chuyển khoản cho đơn này thì đừng huỷ, hãy liên hệ Bili Acoustic.", { code: current.code }))) return;
      const { ok, data } = await post("/api/auth/order-cancel", { code: current.code }).catch(() => ({ ok: false, data: {} }));
      if(!ok){ setText(st, data.error || "Chưa huỷ được. Vui lòng thử lại."); st.className = "form-status err"; return; }
      close(); toast(t("Đã huỷ đơn.")); account.refreshOrders();
    }
  });
  box.addEventListener("keydown", e => {
    if(e.key === "Escape"){ e.stopPropagation(); close(); return; }
    if(e.key !== "Tab") return;
    const items = [...box.querySelectorAll("button")].filter(el => !el.disabled && el.offsetParent !== null);
    const first = items[0], last = items[items.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  });

  return { start, open };
}
