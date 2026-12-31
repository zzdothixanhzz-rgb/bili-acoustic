// =========================================================================
// Bili Acoustic — khung đọc trọn tài liệu trên web cho khách đã được cấp (#fullReader).
// Mở từ nút "Đọc" trên kệ "Sản phẩm của bạn" (src/account.js). Khung đọc thử 3 trang của khách chưa
// mua là phần khác, nằm trong src/main.js.
//
// File PDF lấy từ /api/auth/read: Worker kiểm đăng nhập và quyền ở mỗi lần mở, rồi gửi đúng file PDF nằm
// trong bộ .zip ở kho riêng (còn nén, trang tự giải nén). Vẽ trang bằng pdf.js, chỉ tải khi khách bấm Đọc.
// =========================================================================

import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { t, setText, onLang } from "./i18n.js";

const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
const PAGE_WIDTH = 880;            // bề ngang trang trên máy tính, bằng khung đọc thử
const MAX_PIXELS = 16_000_000;     // iPhone không vẽ được canvas lớn hơn khoảng này

export function initReader(){
  const $ = id => document.getElementById(id);
  const box = $("fullReader"), pane = $("frPages"), count = $("frCount"), pick = $("frPick"), zoomIn = $("frIn"), zoomOut = $("frOut");
  let item = null, onClose = null, lastOverflow = "";
  let run = 0, abort = null, task = null, pdf = null; // run tăng mỗi lần mở / đóng, để bỏ việc cũ còn dở
  let sheets = [], current = 1, zoom = 0, seen = null, near = null;

  /* ---------- tải file ---------- */
  async function fetchPdf(n, signal, progress){
    const r = await fetch(`/api/auth/read?item=${encodeURIComponent(item.itemId)}&file=${n}`, { credentials: "same-origin", signal });
    if(!r.ok || !r.headers.has("X-Pdf-Size")){
      const j = await r.json().catch(() => ({}));
      throw Object.assign(new Error("read"), { say: j.error });
    }
    const packed = +r.headers.get("X-Pdf-Packed"), out = new Uint8Array(+r.headers.get("X-Pdf-Size"));
    let got = 0, at = 0;
    let stream = r.body.pipeThrough(new TransformStream({ transform(chunk, c){ got += chunk.byteLength; progress(got / packed); c.enqueue(chunk); } }));
    if(r.headers.get("X-Pdf-Method") === "8") stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
    const rd = stream.getReader();
    for(;;){
      const { done, value } = await rd.read();
      if(done) break;
      out.set(value, at); at += value.byteLength;
    }
    if(at !== out.length) throw new Error("size");
    return out;
  }

  /* ---------- mở, đóng ---------- */
  function open(it, closed){
    item = it; onClose = closed;
    $("frTitle").textContent = t(it.title);
    pick.hidden = it.pdfs.length < 2;
    pick.replaceChildren(...it.pdfs.map((p, i) => new Option(p.name, i)));
    zoom = 0;
    lastOverflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    box.hidden = false;
    load(0);
    pane.focus();
  }
  function close(){
    if(box.hidden) return;
    drop();
    box.hidden = true; document.body.style.overflow = lastOverflow;
    onClose && onClose();
  }
  function drop(){
    run++;
    abort && abort.abort(); abort = null;
    seen && seen.disconnect(); near && near.disconnect();
    sheets.forEach(blank); sheets = [];
    task && task.destroy(); task = pdf = null;
    pane.replaceChildren(); count.textContent = "";
    paintZoom();
  }

  async function load(n){
    drop();
    const me = run;
    abort = new AbortController();
    const note = notice("Đang mở tài liệu…");
    const pct = document.createElement("p"); pct.className = "num"; note.append(pct);
    pane.replaceChildren(note);
    try{
      const [data, lib] = await Promise.all([
        fetchPdf(n, abort.signal, p => { if(me === run) pct.textContent = Math.min(100, Math.round(p * 100)) + "%"; }),
        import("pdfjs-dist/legacy/build/pdf.min.mjs"),
      ]);
      if(me !== run) return;
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      task = lib.getDocument({ data });
      const doc = await task.promise, first = await doc.getPage(1);
      if(me !== run) return;
      pdf = doc;
      build(first.getViewport({ scale: 1 }));
    }catch(err){
      if(me !== run) return;
      drop();
      const p = err && err.say ? err.say : "Chưa mở được tài liệu trên trình duyệt này. Bạn thử lại, hoặc tải bộ .zip về máy để đọc.";
      const again = document.createElement("button");
      again.type = "button"; again.className = "btn sm"; again.textContent = t("Thử lại");
      again.addEventListener("click", () => { load(n); pane.focus(); });
      const end = notice(p); end.setAttribute("role", "alert"); end.append(buttons(again, zipLink()));
      pane.replaceChildren(end);
    }
  }

  /* ---------- khung báo và nút tải ---------- */
  function notice(text){
    const d = document.createElement("div"); d.className = "rd-end";
    const p = document.createElement("p"); setText(p, text);
    d.append(p);
    return d;
  }
  function buttons(...els){ const d = document.createElement("div"); d.className = "rd-end-btns"; d.append(...els); return d; }
  function zipLink(){
    const a = document.createElement("a");
    a.className = "btn sm line"; a.rel = "nofollow"; a.href = `/api/auth/download?item=${encodeURIComponent(item.itemId)}`;
    a.textContent = t("Tải .zip");
    return a;
  }

  /* ---------- trang ---------- */
  function build(size){
    sheets = Array.from({ length: pdf.numPages }, (_, i) => {
      const el = document.createElement("div");
      el.className = "fr-page"; el.dataset.pg = i + 1;
      el.setAttribute("role", "img"); el.setAttribute("aria-label", t("Trang {i}", { i: i + 1 }));
      el.style.aspectRatio = `${size.width} / ${size.height}`;
      return { n: i + 1, el, canvas: null, job: null };
    });
    const end = notice("Bạn đã đọc hết tài liệu. File kèm theo (nếu có) nằm trong bộ .zip.");
    end.append(buttons(zipLink()));
    pane.replaceChildren(...sheets.map(s => s.el), end);
    current = 1;
    layout(); paintCount();
    pane.scrollTop = 0; pane.scrollLeft = (pane.scrollWidth - pane.clientWidth) / 2;

    // Chỉ vẽ trang đang xem và các trang sát bên, bỏ hình các trang ở xa để điện thoại không hết bộ nhớ.
    near = new IntersectionObserver(es => es.forEach(e => { const s = sheets[e.target.dataset.pg - 1]; e.isIntersecting ? draw(s) : blank(s); }), { root: pane, rootMargin: "120% 0px" });
    // Trang đang đọc là trang nằm ngang giữa khung.
    seen = new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting){ current = +e.target.dataset.pg; paintCount(); } }), { root: pane, rootMargin: "-50% 0px -50% 0px" });
    sheets.forEach(s => { near.observe(s.el); seen.observe(s.el); });
  }
  function paintCount(){ count.textContent = t("Trang {i} / {n}", { i: current, n: sheets.length }); }

  async function draw(s){
    if(s.canvas) return;
    const canvas = s.canvas = document.createElement("canvas"), doc = pdf;
    try{
      const page = await doc.getPage(s.n);
      if(s.canvas !== canvas) return;
      const base = page.getViewport({ scale: 1 });
      s.el.style.aspectRatio = `${base.width} / ${base.height}`;
      const wide = s.el.clientWidth * Math.min(window.devicePixelRatio || 1, 3) / base.width;
      const viewport = page.getViewport({ scale: Math.min(wide, Math.sqrt(MAX_PIXELS / (base.width * base.height))) });
      canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
      s.job = page.render({ canvas, viewport });
      await s.job.promise;
      if(s.canvas === canvas) s.el.replaceChildren(canvas);
    }catch(err){
      if(s.canvas === canvas && doc === pdf){ s.canvas = null; console.error("reader_page", s.n, err && err.name); }
    }
  }
  function blank(s){
    s.job && s.job.cancel(); s.job = null;
    if(s.canvas) s.canvas.width = s.canvas.height = 0;
    s.canvas = null; s.el.replaceChildren();
  }

  /* ---------- phóng to, thu nhỏ ---------- */
  function paintZoom(){
    const held = document.activeElement === zoomIn || document.activeElement === zoomOut;
    zoomOut.disabled = !sheets.length || zoom === 0; zoomIn.disabled = !sheets.length || zoom === ZOOMS.length - 1;
    // Nút đang bấm vừa bị khoá thì trả bàn phím về khung trang, để phím mũi tên và Esc vẫn dùng được.
    if(held && (zoomIn.disabled || zoomOut.disabled) && !document.activeElement?.matches(":enabled")) pane.focus();
  }
  function layout(){
    const cs = getComputedStyle(pane), room = pane.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    pane.style.setProperty("--w", Math.floor(Math.min(PAGE_WIDTH, room) * ZOOMS[zoom]) + "px");
    paintZoom();
  }
  // Đổi cỡ trang mà vẫn giữ đúng chỗ đang đọc ở giữa khung, rồi vẽ lại cho nét.
  function relayout(){
    if(!sheets.length) return;
    const el = sheets[current - 1].el, mid = pane.scrollTop + pane.clientHeight / 2;
    const y = (mid - el.offsetTop) / el.offsetHeight, x = (pane.scrollLeft + pane.clientWidth / 2) / pane.scrollWidth;
    sheets.forEach(blank);
    layout();
    pane.scrollTop = el.offsetTop + y * el.offsetHeight - pane.clientHeight / 2;
    pane.scrollLeft = x * pane.scrollWidth - pane.clientWidth / 2;
    near.disconnect(); sheets.forEach(s => near.observe(s.el)); // báo lại từng trang để vẽ lại
  }
  function setZoom(step){ const z = Math.min(ZOOMS.length - 1, Math.max(0, zoom + step)); if(z !== zoom){ zoom = z; relayout(); } }

  let width = 0, timer;
  window.addEventListener("resize", () => {
    clearTimeout(timer);
    // Trên điện thoại, thanh địa chỉ ẩn / hiện chỉ đổi chiều cao: không cần vẽ lại.
    timer = setTimeout(() => { if(box.hidden || innerWidth === width) return; width = innerWidth; relayout(); }, 150);
  });
  width = innerWidth;

  zoomIn.addEventListener("click", () => setZoom(1));
  zoomOut.addEventListener("click", () => setZoom(-1));
  pick.addEventListener("change", () => load(+pick.value));
  $("frClose").addEventListener("click", close);
  // Nghe ở cả trang (trước mọi khung khác), để Esc luôn đóng khung đọc dù con trỏ bàn phím đang ở đâu.
  document.addEventListener("keydown", e => {
    if(box.hidden) return;
    if(e.key === "Escape"){ e.stopPropagation(); close(); return; }
    if(e.key !== "Tab") return;
    const els = [...box.querySelectorAll("select, button, a, [tabindex='0']")].filter(el => !el.disabled && el.offsetParent !== null);
    const first = els[0], last = els[els.length - 1];
    if(!box.contains(document.activeElement)){ e.preventDefault(); first.focus(); }
    else if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  }, true);
  onLang(() => { if(!box.hidden && sheets.length) paintCount(); });

  return { open };
}
