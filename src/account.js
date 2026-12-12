// =========================================================================
// Bili Acoustic — tài khoản khách: hộp Đăng nhập / Tạo tài khoản / Tài khoản của tôi.
// Gọi /api/auth/* trên Worker (worker/auth.js). Phiên lưu trong cookie HttpOnly,
// trang không đọc được token; chỉ hỏi /api/auth/me để biết đã đăng nhập chưa.
// =========================================================================

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export function initAccount({ toast }){
  const $ = id => document.getElementById(id);
  const box = $("auth"), title = $("authTitle"), tabs = $("authTabs");
  const loginForm = $("loginForm"), signupForm = $("signupForm"), accountView = $("accountView");
  const loginBtn = $("loginBtn"), acctBtn = $("acctBtn");
  let user = null, enabled = true, siteKey = null, view = "login", lastFocus = null;
  let widgetId = null, captchaToken = "", busy = false;

  /* ---------- header buttons ---------- */
  function paintHeader(){
    if(user){
      const first = user.name.trim().split(/\s+/).pop();
      loginBtn.innerHTML = `<span class="nm"></span>`;
      loginBtn.firstChild.textContent = first;
      loginBtn.setAttribute("aria-label", `Tài khoản của ${user.name}`);
      acctBtn.setAttribute("aria-label", `Tài khoản của ${user.name}`);
      acctBtn.classList.add("on");
    } else {
      loginBtn.textContent = "Đăng nhập";
      loginBtn.removeAttribute("aria-label");
      acctBtn.setAttribute("aria-label", "Đăng nhập");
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
  function say(scope, text, kind){ const el = scope.querySelector(".form-status"); el.textContent = text || ""; el.className = "form-status" + (kind ? " " + kind : ""); }

  function show(v){
    view = v;
    const signedIn = v === "account";
    tabs.hidden = signedIn;
    loginForm.hidden = v !== "login";
    signupForm.hidden = v !== "signup";
    accountView.hidden = !signedIn;
    title.textContent = v === "login" ? "Đăng nhập" : v === "signup" ? "Tạo tài khoản" : "Tài khoản của tôi";
    tabs.querySelectorAll("[role=tab]").forEach(t => {
      const on = t.dataset.authView === v;
      t.setAttribute("aria-selected", on); t.tabIndex = on ? 0 : -1;
    });
    if(signedIn){
      $("acName").textContent = user.name;
      $("acEmail").textContent = user.email;
      $("acSince").textContent = new Date(user.createdAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
    }
    if(v === "signup") prepareCaptcha();
  }

  function open(){
    lastFocus = document.activeElement;
    [loginForm, signupForm, accountView].forEach(s => say(s, ""));
    show(user ? "account" : "login");
    box.hidden = false; document.body.style.overflow = "hidden";
    if(!enabled) say(loginForm, "Chức năng tài khoản đang được thiết lập. Bạn vui lòng quay lại sau.", "err");
    focusFirst();
  }
  function close(){
    if(box.hidden) return;
    box.hidden = true; document.body.style.overflow = "";
    lastFocus && lastFocus.focus && lastFocus.focus();
  }
  function focusFirst(){
    const scope = view === "login" ? loginForm : view === "signup" ? signupForm : accountView;
    const el = scope.querySelector("input:not([tabindex='-1']), button");
    el && el.focus();
  }

  loginBtn.addEventListener("click", open);
  acctBtn.addEventListener("click", open);
  box.addEventListener("click", e => {
    if(e.target.closest("[data-auth-close]")) close();
    const v = e.target.closest("[data-auth-view]");
    if(v){ [loginForm, signupForm].forEach(s => say(s, "")); show(v.dataset.authView); focusFirst(); }
    const t = e.target.closest(".pw-toggle");
    if(t){ const inp = $(t.getAttribute("aria-controls")); const on = inp.type === "password"; inp.type = on ? "text" : "password"; t.textContent = on ? "Ẩn" : "Hiện"; t.setAttribute("aria-pressed", on); }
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
      const t = setInterval(() => { if(window.turnstile){ clearInterval(t); resolve(); } }, 100);
      s.addEventListener("error", () => { clearInterval(t); reject(new Error("turnstile")); }, { once: true });
      setTimeout(() => { clearInterval(t); window.turnstile ? resolve() : reject(new Error("turnstile")); }, 15000);
    });
  }
  async function prepareCaptcha(){
    if(!siteKey || widgetId !== null) return;
    try{
      await loadScript();
      widgetId = window.turnstile.render("#su-captcha", {
        sitekey: siteKey, language: "vi", theme: "dark", action: "signup",
        callback: t => { captchaToken = t; },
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
    close(); toast(msg);
  }

  function invalid(form, input, text){ input.setAttribute("aria-invalid", "true"); input.focus(); say(form, text, "err"); }
  [loginForm, signupForm].forEach(f => f.addEventListener("input", e => e.target.removeAttribute("aria-invalid")));

  loginForm.addEventListener("submit", e => {
    e.preventDefault();
    const email = $("li-email"), pass = $("li-pass");
    if(!email.value.trim()) return invalid(loginForm, email, "Vui lòng nhập email.");
    if(!pass.value) return invalid(loginForm, pass, "Vui lòng nhập mật khẩu.");
    run(loginForm, async () => {
      say(loginForm, "Đang đăng nhập…");
      const { ok, data } = await post("/api/auth/login", { email: email.value.trim(), password: pass.value });
      if(!ok){ say(loginForm, data.error || "Chưa đăng nhập được. Vui lòng thử lại.", "err"); pass.select(); return; }
      signedIn(data.user, `Chào ${data.user.name}, bạn đã đăng nhập.`);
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
      signedIn(data.user, `Đã tạo tài khoản. Chào ${data.user.name}!`);
    });
  });

  $("logoutBtn").addEventListener("click", () => run(accountView, async () => {
    const { ok, data } = await post("/api/auth/logout");
    if(!ok){ say(accountView, data.error || "Chưa đăng xuất được. Vui lòng thử lại.", "err"); return; }
    user = null; paintHeader(); close(); toast("Bạn đã đăng xuất.");
  }));

  refresh();
}
