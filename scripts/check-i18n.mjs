// Liệt kê câu tiếng Việt trên trang chính chưa có bản dịch EN / CN (src/lang/).
// Chỉ cảnh báo, không chặn build: câu thiếu bản dịch vẫn hiện bằng tiếng Việt.
// `node scripts/check-i18n.mjs --list` in toàn bộ câu gốc.
import { readFileSync } from "node:fs";
import { CATS, DOCS, COURSES, NEWS, STATE_LABEL } from "../src/data.js";
import en, { RULES as enRules, NEWS as enNews } from "../src/lang/en.js";
import cn, { RULES as cnRules, NEWS as cnNews } from "../src/lang/cn.js";

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const norm = s => s.replace(/\s+/g, " ").trim();
const unesc = s => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const VI = /[à-ỹđÀ-ỸĐ]/;
// Tên riêng, số, ký hiệu: giống nhau ở mọi ngôn ngữ.
const SAME = /^(Bili|BILI|ACOUSTIC|Bili Acoustic|Email|Website|Zalo|Gmail|VI|EN|CN|English|Tiếng Việt|中文|© .+|0328 225 886|\S+@\S+|I{1,3}\.|IV\.|[\d\s/₫*✕.:-]+|(VI|EN|CN), .+)$/;
// Câu của trang /quan-ly/ và trang báo lỗi khi mở thẳng link tải: giữ tiếng Việt.
const SKIP = new Set(["noChat", "badNote", "dlSignIn", "dlNotOwned", "dlMissing"]);
const keys = new Set();

// index.html: câu có data-i18n-html giữ cả thẻ; phần còn lại lấy từng đoạn chữ và thuộc tính.
let html = read("index.html").replace(/[\s\S]*<body>/, "").replace(/<(script|svg)[\s\S]*?<\/\1>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/\n\s*/g, m => m);
html = html.replace(/<(\w+)([^>]*\bdata-i18n-html\b[^>]*)>([\s\S]*?)<\/\1>/g, (m, tag, attrs, inner) => { keys.add(norm(inner)); return `<${tag}${attrs}></${tag}>`; });
for (const m of html.matchAll(/>([^<]+)</g)) keys.add(norm(unesc(m[1])));
for (const m of html.matchAll(/\b(?:placeholder|aria-label|title|alt)="([^"]+)"/g)) keys.add(unesc(m[1]));

// src/*.js: mọi chuỗi có dấu tiếng Việt và mọi tham số của t("…").
for (const f of ["main", "contact", "account", "reader", "checkout", "chat", "chatfiles", "player"]) {
  const js = read(`src/${f}.js`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
  for (const m of js.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) if (VI.test(m[1]) && !m[1].includes("${")) keys.add(JSON.parse(`"${m[1]}"`));
  for (const m of js.matchAll(/\bt\("((?:[^"\\\n]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
}
// Câu báo lỗi của Worker mà trang hiện cho khách (câu có số ghép vào thì do RULES lo).
for (const f of ["index", "auth", "chat", "orders", "chatfiles"]) {
  const js = read(`worker/${f}.js`);
  for (const b of js.matchAll(/(?:FILE_)?MSG = \{([\s\S]*?)\n\};/g)) for (const m of b[1].matchAll(/(\w+): "([^"]+)"/g)) if (!SKIP.has(m[1])) keys.add(m[2]);
  if (f === "index") for (const m of js.matchAll(/error: "([^"]+)"/g)) keys.add(m[1]);
}
for (const c of Object.values(CATS)) keys.add(c.name);
for (const d of DOCS) [d.t, d.x, d.d].forEach(s => keys.add(s));
for (const c of COURSES) { [c.t, c.d, c.dur, c.mode].forEach(s => keys.add(s)); if (!/^\d\d\.\d\d\.\d{4}$/.test(c.start)) keys.add(c.start); }
for (const s of Object.values(STATE_LABEL)) keys.add(s);

const need = [...keys].filter(k => k && !SAME.test(k) && /\p{L}/u.test(k));
if (process.argv.includes("--list")) { console.log(need.join("\n")); process.exit(0); }

const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
const tags = s => (s.match(/<\/?\w+/g) || []).join();
let warn = 0;
const say = (...a) => { warn++; console.warn("  " + a.join(" ")); };
for (const [name, dict, rules, news] of [["EN", en, enRules, enNews], ["CN", cn, cnRules, cnNews]]) {
  for (const k of need) {
    if (!(k in dict)) { if (!rules.some(([re]) => re.test(k))) say(`${name} chưa dịch:`, k); continue; }
    if (vars(k) !== vars(dict[k])) say(`${name} sai chỗ điền {…}:`, k);
    if (tags(k) !== tags(dict[k])) say(`${name} sai thẻ HTML:`, k);
  }
  for (const k of Object.keys(dict)) if (!keys.has(k)) say(`${name} có câu không còn dùng:`, k);
  for (const n of NEWS) {
    if (!news[n.id]) { say(`${name} chưa dịch bài:`, n.t); continue; }
    if (tags(n.body) !== tags(news[n.id].body)) say(`${name} bài dịch lệch cấu trúc:`, n.t);
  }
}
console.log(warn ? `! Bản dịch EN / CN: ${warn} điểm cần xem (không chặn build).` : `✓ Bản dịch EN / CN đủ ${need.length} câu và ${NEWS.length} bài viết.`);
