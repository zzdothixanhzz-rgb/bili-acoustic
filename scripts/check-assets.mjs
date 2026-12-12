// Verifies that every file the site references exists in /public.
// Runs automatically before `npm run build`.
import { existsSync, statSync, readdirSync } from "node:fs";
import { DOCS, PREVIEW_PAGES } from "../src/data.js";

const MAX = 25 * 1024 * 1024; // Cloudflare Pages per-file limit (25 MiB)
const need = ["showroom.jpg", "favicon.svg"];
for (const d of DOCS) {
  if (!d.read) continue;
  need.push(d.read.cover);
  for (let i = 1; i <= Math.min(PREVIEW_PAGES, d.read.pages); i++) need.push(`${d.read.dir}p-${String(i).padStart(2, "0")}.jpg`);
}
// public/ ai cũng mở được: không cho PDF đầy đủ hay ảnh trang sau phần đọc thử lọt vào đây.
const leaked = [];
(function walk(dir, rel) {
  for (const e of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
    const r = rel + e.name;
    if (e.isDirectory()) walk(`${dir}${e.name}/`, `${r}/`);
    else if (/\.(pdf|zip|xlsx?|docx?)$/i.test(e.name)) leaked.push(r);
    else { const m = e.name.match(/^p-(\d+)\.jpg$/); if (m && +m[1] > PREVIEW_PAGES) leaked.push(r); }
  }
})("../public/", "");
if (leaked.length) { console.error("  KHÔNG ĐƯỢC CÔNG KHAI (chỉ bán trong bộ .zip):\n   ", leaked.join("\n    ")); process.exit(1); }
let missing = 0, big = 0;
for (const f of need) {
  const p = new URL(`../public/${f}`, import.meta.url);
  if (!existsSync(p)) { console.error("  THIẾU:", f); missing++; continue; }
  if (statSync(p).size > MAX) { console.error("  QUÁ 25 MiB (Cloudflare Pages không nhận):", f); big++; }
}
if (missing || big) { console.error(`\n✗ ${missing} file thiếu, ${big} file quá lớn.`); process.exit(1); }
console.log(`✓ Đủ ${need.length} file tài nguyên trong /public.`);
