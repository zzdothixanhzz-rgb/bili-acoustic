// =========================================================================
// Bili Acoustic — tìm và lấy file PDF nằm trong bộ .zip ở kho riêng R2, để khách đọc trọn trên web.
//
// Không tải cả bộ .zip về Worker và không giải nén ở đây (gói Cloudflare miễn phí chỉ cho rất ít
// thời gian CPU mỗi yêu cầu): đọc mục lục ở cuối file .zip, rồi chuyển đúng đoạn byte của file PDF
// xuống trình duyệt, trình duyệt tự giải nén (src/reader.js).
// Quyền đọc do worker/auth.js kiểm TRƯỚC khi gọi các hàm ở đây.
// =========================================================================

import { bundleKey } from "./files.js";

const TAIL = 22 + 65535;             // phần kết .zip (22 byte) + ghi chú dài nhất có thể có
const MAX_DIR = 4 * 1024 * 1024;     // mục lục lớn hơn mức này thì coi như không đọc được

// Mục lục đã đọc, theo phiên bản file trong kho (etag). Thay file .zip thì etag đổi nên tự đọc lại.
const cache = new Map();

// → { etag, pdfs: [{ name, method, packed, size, header }] }, tài liệu chính đứng đầu. Không có file .zip thì null.
export async function listPdfs(env, id, etag) {
  const hit = etag && cache.get(id);
  if (hit && hit.etag === etag) return hit;
  const key = bundleKey(id);
  const tail = await env.FILES.get(key, { range: { suffix: TAIL } });
  if (!tail) return null;
  const buf = new Uint8Array(await tail.arrayBuffer());
  const found = { etag: tail.etag, pdfs: await readDirectory(env, key, tail, buf) };
  cache.set(id, found);
  return found;
}

async function readDirectory(env, key, tail, buf) {
  const v = new DataView(buf.buffer);
  let end = buf.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return [];
  const count = v.getUint16(end + 10, true), size = v.getUint32(end + 12, true), start = v.getUint32(end + 16, true);
  if (start === 0xffffffff || size > MAX_DIR || start + size > tail.size) return []; // zip64 hoặc file hỏng

  const from = tail.size - buf.length; // vị trí của buf trong file .zip
  let dir;
  if (start >= from) dir = buf.subarray(start - from, start - from + size);
  else {
    const part = await env.FILES.get(key, { range: { offset: start, length: size }, onlyIf: { etagMatches: tail.etag } });
    if (!part || !part.body) return [];
    dir = new Uint8Array(await part.arrayBuffer());
  }

  const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), utf8 = new TextDecoder();
  const pdfs = [];
  for (let p = 0, i = 0; i < count && p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50; i++) {
    const nameLen = d.getUint16(p + 28, true);
    const name = utf8.decode(dir.subarray(p + 46, p + 46 + nameLen)).replace(/\\/g, "/");
    const method = d.getUint16(p + 10, true), locked = d.getUint16(p + 8, true) & 1;
    const f = { name, method, packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), header: d.getUint32(p + 42, true) };
    const junk = /(^|\/)(__MACOSX\/|\.)/.test(name); // file phụ máy Mac tự thêm
    if (/\.pdf$/i.test(name) && !junk && !locked && (method === 0 || method === 8) && f.size > 0 && f.header !== 0xffffffff) pdfs.push(f);
    p += 46 + nameLen + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  // Tài liệu chính: nằm ngoài cùng (ít thư mục nhất), rồi tới file lớn nhất.
  const depth = f => f.name.split("/").length;
  return pdfs.sort((a, b) => depth(a) - depth(b) || b.size - a.size);
}

// Đoạn byte (còn nén) của một file PDF trong bộ .zip. null: file .zip vừa bị thay hoặc hỏng.
export async function openPdf(env, id, etag, f) {
  const key = bundleKey(id), same = { onlyIf: { etagMatches: etag } };
  const head = await env.FILES.get(key, { range: { offset: f.header, length: 30 }, ...same });
  if (!head || !head.body) return null;
  const h = new DataView(await head.arrayBuffer());
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) return null;
  const offset = f.header + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  if (offset + f.packed > head.size) return null;
  const data = await env.FILES.get(key, { range: { offset, length: f.packed }, ...same });
  return data && data.body ? data.body : null;
}

export const pdfTitle = f => f.name.split("/").pop().replace(/\.pdf$/i, "");
