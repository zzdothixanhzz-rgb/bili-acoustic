// =========================================================================
// Bili Acoustic — tài khoản khách: hộp Đăng nhập / Tạo tài khoản / Tài khoản của tôi.
// Gọi /api/auth/* trên Worker (worker/auth.js). Phiên lưu trong cookie HttpOnly,
// trang không đọc được token; chỉ hỏi /api/auth/me để biết đã đăng nhập chưa.
// Link đặt lại mật khẩu do chủ trang gửi có dạng /#dat-lai-mat-khau=<mã>; mở link là hiện ô đặt mật khẩu mới.
// =========================================================================

import { DOCS } from "./data.js";
import { t, setText, vnd, num, fmtDate, locale, onLang } from "./i18n.js";

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

// Ảnh bìa tài liệu (công khai) để đặt sách lên kệ "Sản phẩm của bạn".
const COVERS = new Map(DOCS.filter(d => d.read && d.read.cover).map(d => [d.id, "/" + d.read.cover.replace(/^\/+/, "")]));
const BOOK_ICON = `<svg class="ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 6.6C10.2 5.3 7.6 4.7 4 4.9v13c3.6-.2 6.2.4 8 1.7 1.8-1.3 4.4-1.9 8-1.7v-13c-3.6-.2-6.2.4-8 1.7z"/><path d="M12 6.6v13"/></svg>`;

export function initAccount({ toast, reader }){
  const $ = id => document.getElementById(id);
  const box = $("auth"), title = $("authTitle"), tabs = $("authTabs");
  const loginForm = $("loginForm"), signupForm = $("signupForm"), accountView = $("accountView"), resetForm = $("resetForm");
  const RESET_HASH = "#dat-lai-mat-khau=";
  let resetToken = "";
  const loginBtn = $("loginBtn"), acctBtn = $("acctBtn");
  let user = null, enabled = true, siteKey = null, view = "login", lastFocus = null;
  let widgetId = null, captchaToken = "", busy = false;
  let afterSignIn = null, payOpener = null;

  /* ---------- header buttons ---------- */
  function paintHeader(){
    if(user){
      const first = user.name.trim().split(/\s+/).pop();
      // Nút có chuyển động nhẹ (vệt sáng, vòng toả, cuốn sách nhún) để khách thấy chỗ xem sản phẩm đã mua.
      loginBtn.innerHTML = `<span class="shine" aria-hidden="true"></span>${BOOK_ICON}<span class="nm"></span>`;
      loginBtn.querySelector(".nm").textContent = first;
      loginBtn.classList.add("signed");
      loginBtn.setAttribute("aria-label", t("Tài khoản của {name}: thông tin và sản phẩm đã mua", { name: user.name }));
      loginBtn.title = t("Tài khoản và sản phẩm của bạn");
      acctBtn.setAttribute("aria-label", t("Tài khoản của {name}: thông tin và sản phẩm đã mua", { name: user.name }));
      acctBtn.title = t("Tài khoản và sản phẩm của bạn");
      acctBtn.classList.add("on");
    } else {
      loginBtn.textContent = t("Đăng nhập");
      loginBtn.classList.remove("signed");
      loginBtn.removeAttribute("aria-label");
      loginBtn.removeAttribute("title");
      acctBtn.setAttribute("aria-label", t("Đăng nhập"));
      acctBtn.removeAttribute("title");
      acctBtn.classList.remove("on");
    }
  }

  async function refresh(){
    try{
      const r = await fetch("/api/auth/me", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      if(!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      user = j.user || null; enabled = j.enabled !== false; siteKey = j.captchaSiteKey || null;
    }catch{ user = null; }
    paintHeader();
  }

  /* ---------- dialog ---------- */
  function say(scope, text, kind){ const el = scope.querySelector(".form-status"); setText(el, text); el.className = "form-status" + (kind ? " " + kind : ""); }

  function show(v){
    view = v;
    const signedIn = v === "account";
    tabs.hidden = signedIn || v === "reset";
    loginForm.hidden = v !== "login";
    signupForm.hidden = v !== "signup";
    resetForm.hidden = v !== "reset";
    accountView.hidden = !signedIn;
    box.querySelector(".auth-panel").classList.toggle("is-account", signedIn);
    setText(title, v === "login" ? "Đăng nhập" : v === "signup" ? "Tạo tài khoản" : v === "reset" ? "Đặt lại mật khẩu" : "Tài khoản của tôi");
    tabs.querySelectorAll("[role=tab]").forEach(tab => {
      const on = tab.dataset.authView === v;
      tab.setAttribute("aria-selected", on); tab.tabIndex = on ? 0 : -1;
    });
    if(signedIn){
      $("acName").textContent = user.name;
      $("acEmail").textContent = user.email;
      $("acSince").textContent = fmtDate(user.createdAt);
      loadOwned(); loadOrders();
    }
    if(v === "signup") prepareCaptcha();
  }

  function open(v){
    lastFocus = document.activeElement;
    [loginForm, signupForm, accountView, resetForm].forEach(s => say(s, ""));
    show(v || (user ? "account" : "login"));
    box.hidden = false; document.body.style.overflow = "hidden";
    if(!enabled) say(loginForm, "Chức năng tài khoản đang được thiết lập. Bạn vui lòng quay lại sau.", "err");
    focusFirst();
  }
  function close(){
    if(box.hidden) return;
    box.hidden = true; document.body.style.overflow = "";
    $("authWhy").hidden = true;
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  function focusFirst(){
    const scope = view === "login" ? loginForm : view === "signup" ? signupForm : view === "reset" ? resetForm : accountView;
    const el = scope.querySelector("input:not([tabindex='-1']), button");
    el && el.focus();
  }

  loginBtn.addEventListener("click", () => open());
  acctBtn.addEventListener("click", () => open());
  box.addEventListener("click", e => {
    if(e.target.closest("[data-auth-close]")) close();
    const v = e.target.closest("[data-auth-view]");
    if(v){ [loginForm, signupForm].forEach(s => say(s, "")); show(v.dataset.authView); focusFirst(); }
    const eye = e.target.closest(".pw-toggle");
    if(eye){ const inp = $(eye.getAttribute("aria-controls")); const on = inp.type === "password"; inp.type = on ? "text" : "password"; setText(eye, on ? "Ẩn" : "Hiện"); eye.setAttribute("aria-pressed", on); }
  });
  tabs.addEventListener("keydown", e => {
    if(e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = view === "login" ? "signup" : "login";
    show(next); tabs.querySelector(`[data-auth-view="${next}"]`).focus();
  });
  box.addEventListener("keydown", e => {
    if(e.key === "Escape"){ e.stopPropagation(); close(); return; }
    if(e.key !== "Tab") return;
    const items = [...box.querySelectorAll("button, input, [tabindex]")].filter(el => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null);
    if(!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  });

  /* ---------- Turnstile (chỉ ở bước tạo tài khoản) ---------- */
  function loadScript(){
    if(window.turnstile) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let s = document.querySelector(`script[src="${TURNSTILE_SRC}"]`);
      if(!s){ s = document.createElement("script"); s.src = TURNSTILE_SRC; s.async = true; document.head.appendChild(s); }
      const iv = setInterval(() => { if(window.turnstile){ clearInterval(iv); resolve(); } }, 100);
      s.addEventListener("error", () => { clearInterval(iv); reject(new Error("turnstile")); }, { once: true });
      setTimeout(() => { clearInterval(iv); window.turnstile ? resolve() : reject(new Error("turnstile")); }, 15000);
    });
  }
  async function prepareCaptcha(){
    if(!siteKey || widgetId !== null) return;
    try{
      await loadScript();
      widgetId = window.turnstile.render("#su-captcha", {
        sitekey: siteKey, language: locale().turnstile, theme: "dark", action: "signup",
        callback: token => { captchaToken = token; },
        "expired-callback": () => { captchaToken = ""; },
        "error-callback": () => { captchaToken = ""; },
      });
    }catch{
      say(signupForm, "Không tải được bước xác minh chống spam. Vui lòng tải lại trang.", "err");
    }
  }
  function resetCaptcha(){ captchaToken = ""; if(widgetId !== null && window.turnstile) window.turnstile.reset(widgetId); }

  /* ---------- submit ---------- */
  async function post(path, body){
    const r = await fetch(path, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    let j = {};
    try{ j = await r.json(); }catch{}
    return { ok: r.ok && j.ok !== false, data: j };
  }

  async function run(form, fn){
    if(busy) return;
    busy = true;
    const btn = form.querySelector(".btn"); btn.disabled = true; btn.setAttribute("aria-busy", "true");
    try{ await fn(); }
    catch{ say(form, "Không kết nối được. Vui lòng kiểm tra mạng rồi thử lại.", "err"); }
    finally{ busy = false; btn.disabled = false; btn.removeAttribute("aria-busy"); }
  }

  function signedIn(u, msg){
    user = u; paintHeader();
    loginForm.reset(); signupForm.reset(); resetCaptcha();
    const next = afterSignIn; afterSignIn = null;
    close(); toast(msg);
    if(next) next();
  }

  function invalid(form, input, text){ input.setAttribute("aria-invalid", "true"); input.focus(); say(form, text, "err"); }
  [loginForm, signupForm, resetForm].forEach(f => f.addEventListener("input", e => e.target.removeAttribute("aria-invalid")));

  loginForm.addEventListener("submit", e => {
    e.preventDefault();
    const email = $("li-email"), pass = $("li-pass");
    if(!email.value.trim()) return invalid(loginForm, email, "Vui lòng nhập email.");
    if(!pass.value) return invalid(loginForm, pass, "Vui lòng nhập mật khẩu.");
    run(loginForm, async () => {
      say(loginForm, "Đang đăng nhập…");
      const { ok, data } = await post("/api/auth/login", { email: email.value.trim(), password: pass.value });
      if(!ok){ say(loginForm, data.error || "Chưa đăng nhập được. Vui lòng thử lại.", "err"); pass.select(); return; }
      signedIn(data.user, t("Chào {name}, bạn đã đăng nhập.", { name: data.user.name }));
    });
  });

  signupForm.addEventListener("submit", e => {
    e.preventDefault();
    const name = $("su-name"), email = $("su-email"), pass = $("su-pass");
    if(!name.value.trim()) return invalid(signupForm, name, "Vui lòng nhập họ tên.");
    if(!email.validity.valid || !email.value.trim()) return invalid(signupForm, email, "Email không đúng định dạng.");
    if([...pass.value].length < 8) return invalid(signupForm, pass, "Mật khẩu cần ít nhất 8 ký tự.");
    if(siteKey && !captchaToken) return say(signupForm, "Vui lòng hoàn tất bước xác minh chống spam.", "err");
    run(signupForm, async () => {
      say(signupForm, "Đang tạo tài khoản…");
      const { ok, data } = await post("/api/auth/signup", {
        name: name.value.trim(), email: email.value.trim(), password: pass.value,
        turnstileToken: captchaToken, website: $("su-website").value,
      });
      if(!ok){ say(signupForm, data.error || "Chưa tạo được tài khoản. Vui lòng thử lại.", "err"); resetCaptcha(); return; }
      signedIn(data.user, t("Đã tạo tài khoản. Chào {name}!", { name: data.user.name }));
    });
  });

  /* ---------- sản phẩm đã mua (chỉ xem): trình bày như một kệ sách ---------- */
  const shelf = $("acOwned"), shelfCount = $("acOwnedCount");

  // Một ô trên kệ: khoang có tấm ván gỗ, sách đứng trên ván, nhãn tên và nút tải nằm dưới ván.
  function slot(cls){
    const li = document.createElement("li"); li.className = cls;
    const niche = document.createElement("div"); niche.className = "niche";
    li.append(niche);
    return { li, niche };
  }
  function shelfNote(text){
    const { li, niche } = slot("slot note");
    const p = document.createElement("p"); p.textContent = t(text);
    niche.append(p);
    shelf.replaceChildren(li);
    shelfCount.textContent = "";
  }
  function book(it, i){
    const { li, niche } = slot("slot");
    li.style.setProperty("--i", i);
    const cover = COVERS.get(it.itemId);
    const vol = document.createElement("span");
    vol.className = "vol" + (cover ? "" : " leather");
    vol.setAttribute("aria-hidden", "true");
    if(cover){
      const img = document.createElement("img");
      img.src = cover; img.alt = ""; img.loading = "lazy"; img.decoding = "async";
      img.width = 480; img.height = 680;
      vol.append(img);
    } else {
      const s = document.createElement("span"); s.className = "vt"; s.textContent = t(it.title);
      vol.append(s);
    }
    niche.append(vol);

    const label = document.createElement("div"); label.className = "label";
    const name = document.createElement("span"); name.className = "t"; name.textContent = name.title = t(it.title);
    // Loại và ngày cấp luôn chiếm hai dòng cố định để mọi cuốn trên kệ thẳng hàng.
    const m = document.createElement("span"); m.className = "m num";
    const k = document.createElement("span"); k.textContent = t(it.kind === "course" ? "Khoá học##một món" : "Tài liệu##một món");
    const dt = document.createElement("span"); dt.textContent = t("Cấp ngày {date}", { date: fmtDate(it.grantedAt) });
    m.append(k, dt);
    label.append(name, m);
    if(it.kind !== "course" && it.pdfs && it.pdfs.length){
      // Đọc trọn tài liệu ngay trên web (src/reader.js); đọc xong thì trở lại kệ sách.
      const b = document.createElement("button");
      b.type = "button"; b.className = "dl rd"; b.innerHTML = `${BOOK_ICON}<span></span>`;
      b.lastChild.textContent = t("Đọc");
      b.setAttribute("aria-label", t("Đọc tài liệu {title}", { title: t(it.title) }));
      b.addEventListener("click", () => { box.inert = true; reader.open(it, () => { box.inert = false; b.focus(); }); });
      label.append(b);
    }
    if(it.file){
      // Worker kiểm đăng nhập và quyền ở mỗi lần tải (worker/auth.js → download).
      const a = document.createElement("a");
      a.className = "dl"; a.href = `/api/auth/download?item=${encodeURIComponent(it.itemId)}`; a.rel = "nofollow";
      a.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14"/></svg><span></span>`;
      a.lastChild.textContent = `${t("Tải .zip")} · ${mb(it.file.size)}`;
      a.setAttribute("aria-label", t("Tải bộ tài liệu {title}, file zip {size}", { title: t(it.title), size: mb(it.file.size) }));
      label.append(a);
    }
    li.append(label);
    return li;
  }
  // Số cột kệ đang hiện (0 khi hộp thoại đang ẩn).
  function colCount(){
    if(!shelf.offsetWidth) return 0;
    const v = getComputedStyle(shelf).gridTemplateColumns.trim();
    return !v || v.includes("(") ? 0 : v.split(/\s+/).length;
  }
  // Lấp chỗ trống ở hàng cuối để tấm ván chạy hết bề ngang kệ.
  function fillRow(){
    shelf.querySelectorAll(".slot.filler").forEach(f => f.remove());
    const books = shelf.querySelectorAll(".slot:not(.note)").length, cols = colCount();
    if(!books || !cols) return;
    const gap = (cols - books % cols) % cols;
    for(let k = 0; k < gap; k++){
      const { li } = slot("slot filler");
      li.setAttribute("aria-hidden", "true");
      shelf.append(li);
    }
  }
  if("ResizeObserver" in window){
    let cols = 0;
    new ResizeObserver(() => { const c = colCount(); if(c && c !== cols){ cols = c; fillRow(); } }).observe(shelf);
  } else {
    addEventListener("resize", fillRow);
  }

  async function loadOwned(){
    shelfNote("Đang tải kệ sách…");
    try{
      const r = await fetch("/api/auth/purchases", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      const j = await r.json();
      if(!r.ok || !j.ok) throw new Error(String(r.status));
      if(!j.items.length){ shelfNote("Kệ sách còn trống. Sau khi bạn thanh toán, Bili Acoustic sẽ đặt sản phẩm lên đây."); return; }
      shelf.replaceChildren(...j.items.map(book));
      shelfCount.textContent = t("{n} sản phẩm", { n: j.items.length });
      fillRow();
    }catch{
      shelfNote("Chưa tải được kệ sách. Vui lòng thử lại sau.");
    }
  }

  /* ---------- đơn chờ thanh toán (mở lại mã QR, huỷ) ---------- */
  async function loadOrders(){
    const wrap = $("acOrdersBox"), list = $("acOrders");
    try{
      const r = await fetch("/api/auth/orders", { headers: { Accept: "application/json" }, credentials: "same-origin" });
      const j = await r.json();
      if(!r.ok || !j.ok) throw new Error(String(r.status));
      const pending = j.orders.filter(o => o.status === "pending");
      wrap.hidden = !pending.length;
      list.replaceChildren(...pending.map(o => {
        const li = document.createElement("li");
        const name = document.createElement("span"); name.className = "t"; name.textContent = o.items.map(i => t(i.title)).join(", ");
        const m = document.createElement("span"); m.className = "m num"; m.textContent = `${o.code} · ${vnd(o.amount)} · ${fmtDate(o.createdAt)}`;
        li.append(name, m);
        if(o.pay && payOpener){
          const b = document.createElement("button");
          b.type = "button"; b.className = "linkish dl"; b.textContent = t("Xem mã QR chuyển khoản");
          b.addEventListener("click", () => { close(); payOpener(o); });
          li.append(b);
        }
        return li;
      }));
    }catch{
      wrap.hidden = true;
    }
  }

  /* ---------- đặt lại mật khẩu bằng link chủ trang gửi ---------- */
  function readResetLink(){
    if(!location.hash.startsWith(RESET_HASH)) return;
    resetToken = location.hash.slice(RESET_HASH.length);
    // Bỏ mã khỏi thanh địa chỉ để không lộ khi khách chép link trang.
    history.replaceState(null, "", location.pathname + location.search);
    open("reset");
  }
  window.addEventListener("hashchange", readResetLink);

  resetForm.addEventListener("submit", e => {
    e.preventDefault();
    const pass = $("rs-pass"), pass2 = $("rs-pass2");
    if([...pass.value].length < 8) return invalid(resetForm, pass, "Mật khẩu cần ít nhất 8 ký tự.");
    if(pass.value !== pass2.value) return invalid(resetForm, pass2, "Hai mật khẩu chưa khớp nhau.");
    run(resetForm, async () => {
      say(resetForm, "Đang lưu…");
      const { ok, data } = await post("/api/auth/reset", { token: resetToken, password: pass.value });
      if(!ok){ say(resetForm, data.error || "Chưa lưu được. Vui lòng thử lại.", "err"); return; }
      resetToken = ""; resetForm.reset();
      signedIn(data.user, t("Đã đổi mật khẩu. Bạn đã đăng nhập."));
    });
  });

  $("logoutBtn").addEventListener("click", () => run(accountView, async () => {
    const { ok, data } = await post("/api/auth/logout");
    if(!ok){ say(accountView, data.error || "Chưa đăng xuất được. Vui lòng thử lại.", "err"); return; }
    user = null; paintHeader(); close(); toast(t("Bạn đã đăng xuất."));
  }));

  // Đổi ngôn ngữ: vẽ lại nút tài khoản, kệ sách và đơn đang hiện; ô xác minh chống spam dựng lại.
  onLang(() => {
    paintHeader();
    if(user && !box.hidden && view === "account") show("account");
    if(widgetId !== null && !busy){
      window.turnstile.remove(widgetId); widgetId = null; captchaToken = "";
      if(!box.hidden && view === "signup") prepareCaptcha();
    }
  });

  refresh().then(readResetLink);

  return {
    getUser: () => user,
    // Mở hộp đăng nhập kèm lý do; đăng nhập / tạo tài khoản xong thì chạy then().
    openFor(v, why, then){
      afterSignIn = then || null;
      open(v);
      const el = $("authWhy"); setText(el, why); el.hidden = !why;
    },
    refreshOrders: () => { if(user && !box.hidden && view === "account") loadOrders(); },
    setPayOpener: fn => { payOpener = fn; },
  };
}

function mb(bytes){
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${num(bytes / 1024 / 1024, { maximumFractionDigits: 1 })} MB`;
}
