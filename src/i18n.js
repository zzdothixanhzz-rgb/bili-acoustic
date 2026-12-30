// =========================================================================
// Bili Acoustic — ngôn ngữ trang: VI (gốc), EN, CN.
// Tiếng Việt trong index.html, src/*.js và câu báo lỗi của Worker là bản gốc, đồng thời là "khoá"
// để tra bản dịch trong src/lang/en.js và src/lang/cn.js (chỉ tải khi khách chọn EN hoặc CN).
// Câu nào chưa có bản dịch thì trang hiện tiếng Việt. `npm run check` liệt kê các câu còn thiếu.
//
// Thêm / sửa chữ: viết tiếng Việt như trước, rồi thêm một dòng cùng khoá vào hai file trong src/lang/.
// Trang /quan-ly/ không gọi initLang nên luôn là tiếng Việt.
// =========================================================================

const KEY = "bili_lang"; // index.html cũng đọc khoá này để không loé chữ Việt trước khi đổi
const LANGS = {
  vi: { html: "vi", date: "vi-VN", num: "vi-VN", turnstile: "vi" },
  en: { html: "en", date: "en-GB", num: "en-US", turnstile: "en", load: () => import("./lang/en.js") },
  cn: { html: "zh-CN", date: "zh-CN", num: "zh-CN", turnstile: "zh-cn", load: () => import("./lang/cn.js") },
};

let lang = "vi", dict = {}, rules = [], news = {};
const listeners = [];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const norm = s => s.replace(/\s+/g, " ").trim();

export const locale = () => LANGS[lang];

// t("Trang {n}", { n: 3 }) → câu theo ngôn ngữ đang chọn.
export function t(source, vars){
  let s = source;
  if(lang !== "vi" && typeof source === "string"){
    if(has(dict, source)) s = dict[source];
    else for(const [re, to] of rules){ if(re.test(source)){ s = source.replace(re, to); break; } }
  }
  if(typeof s === "string") s = s.replace(/##.*$/, ""); // "Tài liệu##một món": phần sau ## chỉ để phân biệt nghĩa khi dịch
  // {n} điền giá trị; {n:s} thêm "s" số nhiều tiếng Anh khi n khác 1.
  return vars ? s.replace(/\{(\w+)(?::(\w+))?\}/g, (m, k, plural) => !has(vars, k) ? m : plural ? (vars[k] === 1 ? "" : plural) : vars[k]) : s;
}

// Đặt chữ cho một phần tử và nhớ câu gốc, để khi đổi ngôn ngữ dòng đang hiện cũng đổi theo.
const live = new Map();
export function setText(el, source, vars){
  const text = source ? t(source, vars) : "";
  el.textContent = text;
  if(source) live.set(el, { source, vars, text }); else live.delete(el);
}

export const vnd = n => n.toLocaleString(locale().num) + "₫";
export const num = (n, opt) => n.toLocaleString(locale().num, opt);

// Ngày đầy đủ từ mốc thời gian: 05/12/2026 · 05 Dec 2026 · 2026/12/05
export function fmtDate(ms){
  return new Date(ms).toLocaleDateString(locale().date, { day: "2-digit", month: lang === "en" ? "short" : "2-digit", year: "numeric" });
}
// Ngày ghi trong src/data.js, src/news.js dạng 05.12.2026. Chữ khác ("Đã học 09.2026") thì tra bản dịch.
export function fmtDay(s){
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s || "");
  if(!m || lang === "vi") return t(s);
  return fmtDate(new Date(+m[3], +m[2] - 1, +m[1]).getTime());
}
export const fmtTime = d => new Intl.DateTimeFormat(locale().date, { hour: "2-digit", minute: "2-digit" }).format(d);
export const fmtDayMonth = d => new Intl.DateTimeFormat(locale().date, { day: "2-digit", month: lang === "en" ? "short" : "2-digit" }).format(d);

// Bài viết: bản dịch nằm trong src/lang/*-news.js theo id; thiếu bài nào thì bài đó giữ tiếng Việt.
export function article(n){ return lang !== "vi" && has(news, n.id) ? { ...n, ...news[n.id] } : n; }

// Chạy fn mỗi khi ngôn ngữ đổi (vẽ lại phần do JavaScript dựng).
export function onLang(fn){ listeners.push(fn); }

/* ---------- chữ có sẵn trong index.html ---------- */
const ATTRS = ["placeholder", "aria-label", "title", "alt"];
const statics = []; // [hàm đặt, câu gốc, phần trắng đầu, phần trắng cuối]
function collect(root){
  // data-i18n-html: câu có thẻ bên trong (<b>, <em>), dịch cả câu.
  root.querySelectorAll("[data-i18n-html]").forEach(el => statics.push([v => { el.innerHTML = v; }, norm(el.innerHTML), "", ""]));
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while(w.nextNode()){
    const n = w.currentNode, src = norm(n.data);
    if(!src || !n.parentElement || n.parentElement.closest("script, style, svg, [data-i18n-html], #lang")) continue;
    statics.push([v => { n.data = v; }, src, /^\s*/.exec(n.data)[0], /\s*$/.exec(n.data)[0]]);
  }
  root.querySelectorAll(ATTRS.map(a => `[${a}]`).join(",")).forEach(el => {
    for(const a of ATTRS){ const v = el.getAttribute(a); if(v) statics.push([x => el.setAttribute(a, x), v, "", ""]); }
  });
}
function paintStatics(){ for(const [set, src, a, b] of statics) set(a + t(src) + b); }

// Phông chữ Hán có chân cho tiêu đề, chỉ tải khi xem tiếng Trung (Google chia nhỏ theo chữ có trên trang).
function hanFont(){
  if(document.getElementById("hanFont")) return;
  const l = document.createElement("link");
  l.id = "hanFont"; l.rel = "stylesheet";
  l.href = "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@500;600&display=swap";
  document.head.append(l);
}

/* ---------- nút chọn ---------- */
let want = "vi";
async function setLang(code, save){
  if(!has(LANGS, code)) code = "vi";
  want = code;
  let mod = { default: {}, RULES: [], NEWS: {} };
  if(LANGS[code].load) mod = await LANGS[code].load();
  if(want !== code) return; // khách đã bấm ngôn ngữ khác trong lúc chờ tải
  if(code !== lang){
    lang = code; dict = mod.default; rules = mod.RULES; news = mod.NEWS;
    document.documentElement.lang = LANGS[code].html;
    if(code === "cn") hanFont();
    paintStatics();
    for(const [el, o] of live){ if(el.textContent === o.text){ o.text = t(o.source, o.vars); el.textContent = o.text; } else live.delete(el); }
    listeners.forEach(fn => fn());
  }
  paintSwitch();
  if(save){ try{ localStorage.setItem(KEY, code); }catch{} }
}

function paintSwitch(){
  const box = document.getElementById("lang");
  box.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  box.querySelector(".lang-cur span").textContent = lang.toUpperCase();
}

function initSwitch(onError){
  const box = document.getElementById("lang"), cur = box.querySelector(".lang-cur");
  const toggle = on => { box.classList.toggle("open", on); cur.setAttribute("aria-expanded", String(on)); };
  cur.addEventListener("click", () => toggle(!box.classList.contains("open")));
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-lang]");
    if(!b) return;
    if(box.classList.contains("open")){ toggle(false); cur.focus(); }
    setLang(b.dataset.lang, true).catch(onError);
  });
  document.addEventListener("click", e => { if(!box.contains(e.target)) toggle(false); });
  box.addEventListener("keydown", e => { if(e.key === "Escape" && box.classList.contains("open")){ e.stopPropagation(); toggle(false); cur.focus(); } });
}

// Gọi một lần ở src/main.js, trước khi JavaScript sửa chữ trên trang.
export function initLang(onError){
  collect(document.body);
  initSwitch(onError);
}
// Gọi sau khi trang đã dựng xong: áp ngôn ngữ khách đã chọn lần trước.
export async function restoreLang(){
  let saved = null;
  try{ saved = localStorage.getItem(KEY); }catch{}
  try{ if(saved && saved !== "vi") await setLang(saved, false); }
  catch{ want = lang; } // không tải được bản dịch: giữ tiếng Việt
  finally{ document.documentElement.classList.remove("lang-wait"); }
}
