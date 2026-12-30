// =========================================================================
// Bili Acoustic — form Liên hệ / Đặt lịch khảo sát (#dat-lich)
// Gửi tới Worker /api/contact. Chống spam bằng Cloudflare Turnstile (explicit render),
// script Turnstile chỉ tải khi form sắp vào màn hình.
// =========================================================================
import { COURSES } from "./data.js";
import { t, setText, fmtDay, locale, onLang } from "./i18n.js";

const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export function initContactForm(){
  const form = document.getElementById("contactForm");
  if(!form) return;
  const $f = id => document.getElementById(id);
  const status = $f("cf-status"), submit = $f("cf-submit"), box = $f("cf-turnstile");
  const msg = $f("cf-message"), count = $f("cf-count");
  let widgetId = null, ready = false, configured = null, sending = false;

  // Ngày mong muốn: không cho chọn ngày đã qua (theo giờ máy người dùng).
  const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  $f("cf-date").min = now.toISOString().slice(0, 10);

  // Gợi ý ngày khai giảng khi khách chọn "Đào tạo" / "Mua tài liệu / khoá học" (đọc từ COURSES).
  const today = now.toISOString().slice(0, 10);
  const upcoming = COURSES.filter(c => {
    if(c.state === "ended") return false;
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(c.start || "");
    return !m || `${m[3]}-${m[2]}-${m[1]}` >= today;
  });
  const courseHint = $f("cf-courses");
  const service = $f("cf-service");
  function updateCourseHint(){
    const show = upcoming.length && (service.value === "Đào tạo" || service.value === "Mua tài liệu / khoá học");
    courseHint.hidden = !show;
    if(show) courseHint.textContent = t("Lịch khai giảng sắp tới: {list}", { list: upcoming.map(c => `${t(c.t)} (${fmtDay(c.start)})`).join(" · ") });
  }
  service.addEventListener("change", updateCourseHint);
  onLang(() => { updateCourseHint(); submit.textContent = t(sending ? "Đang gửi…" : "Gửi yêu cầu"); });

  msg.addEventListener("input", () => { count.textContent = `${msg.value.length} / 2000`; });

  function say(text, kind){ setText(status, text); status.className = "form-status" + (kind ? " " + kind : ""); }

  function showNotConfigured(){
    configured = false;
    $f("cf-off").hidden = false;
    submit.disabled = true;
    box.replaceChildren();
  }

  async function loadConfig(){
    try{
      const r = await fetch("/api/contact/config", { headers: { Accept: "application/json" } });
      if(!r.ok) return null;
      const j = await r.json();
      return typeof j.siteKey === "string" && j.siteKey ? j.siteKey : null;
    }catch{ return null; }
  }

  function loadScript(){
    if(window.turnstile) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = TURNSTILE_SRC; s.async = true; s.defer = true;
      s.onload = () => resolve(); s.onerror = () => reject(new Error("turnstile"));
      document.head.appendChild(s);
    });
  }

  function renderCaptcha(siteKey){
    widgetId = window.turnstile.render(box, {
      sitekey: siteKey, theme: "dark", language: locale().turnstile, action: "contact",
      "expired-callback": () => window.turnstile.reset(widgetId),
    });
  }

  async function setup(){
    const siteKey = await loadConfig();
    if(!siteKey){ showNotConfigured(); return; }
    configured = true;
    try{
      await loadScript();
      renderCaptcha(siteKey);
      ready = true;
      // Đổi ngôn ngữ: dựng lại ô xác minh theo ngôn ngữ mới (trừ lúc đang gửi).
      onLang(() => { if(!sending){ window.turnstile.remove(widgetId); renderCaptcha(siteKey); } });
    }catch{
      say("Không tải được bước xác minh chống spam. Vui lòng tải lại trang hoặc liên hệ qua email / điện thoại ở cuối trang.", "err");
    }
  }

  // Chỉ tải cấu hình + script Turnstile khi form sắp vào màn hình.
  if("IntersectionObserver" in window){
    const io = new IntersectionObserver(es => { if(es.some(e => e.isIntersecting)){ io.disconnect(); setup(); } }, { rootMargin: "600px 0px" });
    io.observe(form);
  } else setup();

  form.addEventListener("input", e => { if(e.target.getAttribute("aria-invalid")) e.target.removeAttribute("aria-invalid"); });

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if(sending) return;
    if(configured === false){ showNotConfigured(); return; }

    const phone = $f("cf-phone"), email = $f("cf-email");
    if(!phone.value.trim() && !email.value.trim()){
      phone.setAttribute("aria-invalid", "true"); email.setAttribute("aria-invalid", "true");
      say("Vui lòng nhập số điện thoại hoặc email để chúng tôi liên hệ lại.", "err"); phone.focus(); return;
    }
    if(!form.reportValidity()) return;

    const token = ready && window.turnstile ? window.turnstile.getResponse(widgetId) : "";
    if(!token){ say("Vui lòng hoàn tất bước xác minh chống spam rồi gửi lại.", "err"); return; }

    const fd = new FormData(form);
    const body = {};
    for(const k of ["name","phone","email","company","service","preferredDate","message","website"]) body[k] = String(fd.get(k) ?? "");
    body.turnstileToken = token;

    sending = true; submit.disabled = true; submit.setAttribute("aria-busy", "true");
    submit.textContent = t("Đang gửi…");
    say("Đang gửi yêu cầu…");
    try{
      const r = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
      let j = null; try{ j = await r.json(); }catch{}
      if(r.ok && j && j.ok){
        form.reset(); count.textContent = "0 / 2000"; updateCourseHint();
        say("Đã gửi yêu cầu. Cảm ơn bạn! Chúng tôi sẽ liên hệ lại trong giờ làm việc.", "ok");
      } else {
        if(r.status === 503) showNotConfigured();
        say((j && j.error) || "Chưa gửi được yêu cầu. Vui lòng thử lại sau ít phút.", "err");
      }
    }catch{
      say("Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.", "err");
    }finally{
      // Mã Turnstile chỉ dùng được một lần: luôn lấy mã mới sau mỗi lần gửi.
      if(ready && window.turnstile) window.turnstile.reset(widgetId);
      sending = false; submit.textContent = t("Gửi yêu cầu"); submit.removeAttribute("aria-busy");
      if(configured !== false) submit.disabled = false;
    }
  });
}
