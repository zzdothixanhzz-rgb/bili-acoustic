// =========================================================================
// Bili Acoustic — trò chuyện trực tiếp trong khung "Cần tư vấn trực tiếp?" (nút tròn góc phải).
// Gọi Worker /api/chat/* (worker/chat.js). Khách vãng lai giữ cuộc trò chuyện bằng mã ngẫu nhiên
// trong localStorage; khách đã đăng nhập thì cuộc trò chuyện còn gắn với tài khoản.
// Hỏi tin mới mỗi 4 giây khi khung đang mở, mỗi 45 giây khi đóng (để hiện chấm số tin chưa đọc),
// dừng hẳn khi thẻ trình duyệt bị ẩn. Nội dung tin nhắn chỉ hiển thị bằng textContent.
// Gửi ảnh / tệp: nút kẹp giấy, dán ảnh (Ctrl + V) hoặc kéo thả vào khung, tối đa 90 MB mỗi tệp, lưu 24 giờ.
// File nằm trong kho riêng; trình duyệt tải về bằng fetch kèm mã cuộc trò chuyện rồi hiện ảnh
// bằng blob: URL, nên không ai ngoài khách và chủ trang mở được.
// =========================================================================

import { checkFile, sizeText, EXPIRED_TEXT, keepText } from "./chatfiles.js";
import { t, setText, fmtTime, fmtDayMonth, onLang } from "./i18n.js";

const KEY = "bili_chat_token";
const OPEN_MS = 4000, CLOSED_MS = 45000;

export function initChat(){
  const $ = id => document.getElementById(id);
  const box = $("chatbox"), fab = $("fab"), dot = $("fabDot"), log = $("cbLog");
  const startForm = $("cbStart"), sendForm = $("cbSend"), err = $("cbErr");
  const statusText = $("cbStatusText"), statusEl = $("cbStatus"), input = $("cb-msg");
  const attachBtn = $("cbAttach"), fileInput = $("cbFile"), upEl = $("cbUp");
  if(!box || !fab) return { close(){} };
  initAlt($);

  let token = null;
  try{ token = localStorage.getItem(KEY); }catch{}
  let conv = null, lastId = 0, timer = null, busy = false, loaded = false, enabled = true;

  const stamp = ms => {
    const d = new Date(ms), today = new Date();
    return d.toDateString() === today.toDateString() ? fmtTime(d) : `${fmtTime(d)} · ${fmtDayMonth(d)}`;
  };

  async function call(path, body){
    const headers = { Accept: "application/json" };
    if(token) headers["X-Chat-Token"] = token;
    const opt = { credentials: "same-origin", headers };
    if(body !== undefined){ opt.method = "POST"; headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
    const r = await fetch(path, opt);
    let j = {};
    try{ j = await r.json(); }catch{}
    return { ok: r.ok && j.ok !== false, data: j };
  }

  function showErr(text){ setText(err, text); }

  // Ảnh / tệp: tải bằng fetch (kèm mã cuộc trò chuyện), giữ blob: URL để không tải lại.
  const blobs = new Map();
  async function fileUrl(id){
    if(blobs.has(id)) return blobs.get(id);
    const headers = {};
    if(token) headers["X-Chat-Token"] = token;
    const p = fetch(`/api/chat/file?id=${id}`, { credentials: "same-origin", headers })
      .then(r => { if(!r.ok) throw new Error(r.status === 410 ? "expired" : "file"); return r.blob(); })
      .then(b => URL.createObjectURL(b));
    blobs.set(id, p);
    p.catch(() => blobs.delete(id));
    return p;
  }
  async function saveFile(f, btn){
    try{
      btn.disabled = true;
      const url = await fileUrl(f.id);
      const a = document.createElement("a");
      a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove();
    }catch(e){ showErr(e && e.message === "expired" ? EXPIRED_TEXT : "Không tải được tệp. Bạn thử lại nhé."); }
    finally{ btn.disabled = false; }
  }
  function expiredEl(f){
    const p = document.createElement("p");
    p.className = "cb-gone";
    p.textContent = `${t(f.image ? "Ảnh {name}" : "Tệp {name}", { name: f.name })}: ${t(EXPIRED_TEXT).toLowerCase()}`;
    return p;
  }
  function attachmentEl(f){
    if(f.expired || (f.expiresAt && f.expiresAt <= Date.now())) return expiredEl(f);
    if(f.image){
      const wrap = document.createElement("button");
      wrap.type = "button"; wrap.className = "cb-img";
      wrap.setAttribute("aria-label", t("Xem ảnh {name}", { name: f.name }));
      const img = document.createElement("img");
      img.alt = f.name; img.decoding = "async";
      img.addEventListener("load", () => { if(log.scrollHeight - log.scrollTop - log.clientHeight < 260) log.scrollTop = log.scrollHeight; });
      wrap.title = keepText(f.expiresAt);
      fileUrl(f.id).then(u => { img.src = u; }).catch(e => { wrap.replaceWith(e && e.message === "expired" ? expiredEl(f) : Object.assign(document.createElement("p"), { className: "cb-gone", textContent: t("Không tải được ảnh {name}", { name: f.name }) })); });
      wrap.append(img);
      wrap.addEventListener("click", () => viewImage(f));
      return wrap;
    }
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "cb-file";
    btn.title = t("Tải tệp về máy");
    const n = document.createElement("b"); n.textContent = f.name;
    const z = document.createElement("small"); z.textContent = `${sizeText(f.size)} · ${t("Tải về")} · ${keepText(f.expiresAt)}`;
    btn.append(n, z);
    btn.addEventListener("click", () => saveFile(f, btn));
    return btn;
  }
  // Xem ảnh to trong khung, có nút tải về.
  let viewer = null;
  function viewImage(f){
    if(!viewer){
      viewer = document.createElement("div");
      viewer.className = "cb-view"; viewer.hidden = true;
      viewer.setAttribute("role", "dialog"); viewer.setAttribute("aria-label", t("Xem ảnh"));
      viewer.innerHTML = '<img alt=""><div class="cb-view-acts"><button class="btn sm" type="button" data-act="dl"></button><button class="btn sm line" type="button" data-act="x"></button></div>';
      setText(viewer.querySelector('[data-act="dl"]'), "Tải về"); setText(viewer.querySelector('[data-act="x"]'), "Đóng");
      viewer.addEventListener("click", e => {
        const act = e.target.dataset && e.target.dataset.act;
        if(act === "dl") saveFile(viewer._f, e.target);
        else if(act === "x" || e.target === viewer) viewer.hidden = true;
      });
      document.addEventListener("keydown", e => { if(e.key === "Escape" && viewer && !viewer.hidden){ viewer.hidden = true; e.stopPropagation(); } }, true);
      document.body.append(viewer);
    }
    viewer._f = f;
    const img = viewer.querySelector("img");
    img.alt = f.name; img.removeAttribute("src");
    fileUrl(f.id).then(u => { img.src = u; }).catch(() => {});
    viewer.hidden = false;
    viewer.querySelector('[data-act="x"]').focus({ preventScroll: true });
  }

  const shown = []; // tin đang hiện, để dựng lại khi đổi ngôn ngữ
  function addMessages(list){
    for(const m of list){
      if(m.id <= lastId) continue;
      shown.push(m); drawMessage(m);
      lastId = m.id;
    }
    if(list.length) log.scrollTop = log.scrollHeight;
  }
  function drawMessage(m){
    const row = document.createElement("div");
    row.className = "cb-msg " + (m.from === "owner" ? "them" : "me") + (m.file ? " has-file" : "");
    let b;
    if(m.file) b = attachmentEl(m.file);
    else{ b = document.createElement("p"); b.textContent = m.body; }
    const time = document.createElement("span");
    time.className = "cb-t";
    time.textContent = (m.from === "owner" ? "Bili Acoustic · " : "") + stamp(m.at);
    row.append(b, time);
    log.append(row);
  }

  // Dòng trạng thái ngắn, một dòng, để phần trò chuyện có nhiều chỗ hơn.
  function setOnline(on){
    statusEl.classList.toggle("on", on);
    let text, tip;
    if(conv && conv.closed){ text = "Đã kết thúc · nhắn tiếp để mở lại"; tip = "Cuộc trò chuyện đã kết thúc. Bạn nhắn tiếp thì bên mình vẫn nhận được."; }
    else if(on){ text = "Đang trực tuyến"; tip = "Bili Acoustic đang trực tuyến, sẽ trả lời bạn ngay."; }
    else if(conv){ text = "Đang vắng · tin đã lưu, quay lại để xem trả lời"; tip = "Bên mình chưa trực tuyến. Tin nhắn đã được lưu, bạn quay lại trang này để xem trả lời."; }
    else{ text = "Trả lời trong giờ làm việc"; tip = "Nhắn ngay tại đây, bên mình trả lời trong giờ làm việc."; }
    setText(statusText, text); statusEl.title = t(tip);
  }

  function render(){
    const has = Boolean(conv);
    log.hidden = !has; sendForm.hidden = !has || !enabled; startForm.hidden = has || !enabled;
  }

  let unread = 0;
  function setDot(n){
    dot.hidden = !n;
    dot.textContent = n > 9 ? "9+" : String(n || "");
    unread = n;
    fab.setAttribute("aria-label", t("Cần tư vấn trực tiếp?") + (n ? " " + t("{n} tin nhắn mới", { n }) : ""));
  }

  async function poll(){
    clearTimeout(timer); timer = null;
    if(document.hidden) return;
    if(!token && loaded && !conv && box.hidden) return; // chưa có cuộc trò chuyện: không cần hỏi khi khung đóng
    const open = !box.hidden;
    try{
      const q = new URLSearchParams({ after: String(lastId) });
      if(open) q.set("read", "1");
      const { ok, data } = await call("/api/chat/state?" + q);
      if(ok){
        loaded = true;
        enabled = data.enabled !== false;
        if(!enabled){ setText(statusText, "Đang thiết lập · nhắn Zalo hoặc email giúp bên mình"); render(); return; }
        if(data.conversation){
          if(conv && conv.id !== data.conversation.id){ log.replaceChildren(); shown.length = 0; lastId = 0; }
          conv = data.conversation;
          addMessages(data.messages || []);
        }else if(!conv && data.user){
          const n = $("cb-name"); if(!n.value) n.value = data.user.name;
          const c = $("cb-contact"); if(!c.value) c.value = data.user.email;
        }
        setOnline(Boolean(data.ownerOnline));
        setDot(open ? 0 : data.unread || 0);
        render();
      }
    }catch{}
    schedule();
  }

  function schedule(){
    clearTimeout(timer);
    if(document.hidden || !enabled) return;
    if(!box.hidden) timer = setTimeout(poll, OPEN_MS);
    else if(conv || token) timer = setTimeout(poll, CLOSED_MS);
  }

  function open(show){
    box.hidden = !show;
    fab.setAttribute("aria-expanded", String(show));
    if(show){
      setDot(0); showErr("");
      poll();
      setTimeout(() => (conv ? input : $("cb-name").value ? $("cb-first") : $("cb-name")).focus({ preventScroll: true }), 30);
    }else schedule();
  }

  fab.addEventListener("click", () => open(box.hidden));
  $("cbClose").addEventListener("click", () => { open(false); fab.focus(); });
  document.addEventListener("visibilitychange", () => { if(!document.hidden) poll(); else { clearTimeout(timer); timer = null; } });

  startForm.addEventListener("submit", async e => {
    e.preventDefault();
    if(busy) return;
    const name = $("cb-name").value.trim(), message = $("cb-first").value.trim();
    if(!name){ showErr("Bạn cho bên mình biết tên để tiện xưng hô nhé."); $("cb-name").focus(); return; }
    if(!message){ showErr("Bạn chưa nhập tin nhắn."); $("cb-first").focus(); return; }
    busy = true; showErr(""); const btn = startForm.querySelector(".btn"); btn.disabled = true;
    try{
      const { ok, data } = await call("/api/chat/start", { name, contact: $("cb-contact").value.trim(), message, website: $("cb-website").value });
      if(!ok){ showErr(data.error || "Chưa gửi được. Bạn thử lại sau ít phút nhé."); return; }
      if(data.token){ token = data.token; try{ localStorage.setItem(KEY, token); }catch{} }
      if(data.conversation) conv = data.conversation;
      if(data.messages) addMessages(data.messages);
      if(data.message) addMessages([data.message]);
      startForm.reset();
      render(); setOnline(statusEl.classList.contains("on"));
      input.focus();
    }catch{ showErr("Không kết nối được. Bạn kiểm tra mạng rồi thử lại."); }
    finally{ busy = false; btn.disabled = false; }
  });

  async function send(){
    const message = input.value.trim();
    if(!message || busy) return;
    busy = true; showErr(""); const btn = sendForm.querySelector(".btn"); btn.disabled = true;
    try{
      const { ok, data } = await call("/api/chat/send", { message });
      if(!ok){ showErr(data.error || "Chưa gửi được. Bạn thử lại nhé."); return; }
      input.value = ""; grow();
      if(conv) conv.closed = false;
      addMessages([data.message]);
      setOnline(statusEl.classList.contains("on"));
    }catch{ showErr("Không kết nối được. Bạn kiểm tra mạng rồi thử lại."); }
    finally{ busy = false; btn.disabled = false; input.focus(); }
  }
  sendForm.addEventListener("submit", e => { e.preventDefault(); send(); });
  // Enter để gửi, Shift + Enter để xuống dòng.
  input.addEventListener("keydown", e => { if(e.key === "Enter" && !e.shiftKey && !e.isComposing){ e.preventDefault(); send(); } });
  function grow(){ input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; }
  input.addEventListener("input", grow);

  // Gửi ảnh / tệp, lần lượt từng tệp, có phần trăm đang gửi.
  let uploading = false;
  function setUp(text){ upEl.textContent = text || ""; upEl.hidden = !text; }
  function uploadOne(f){
    return new Promise(resolve => {
      const ck = checkFile(f);
      if(ck.error){ showErr(ck.error); resolve(false); return; }
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/chat/upload");
      xhr.setRequestHeader("Accept", "application/json");
      xhr.setRequestHeader("X-File-Name", encodeURIComponent(ck.name));
      if(token) xhr.setRequestHeader("X-Chat-Token", token);
      setUp(t("Đang gửi {name}…", { name: ck.name }));
      xhr.upload.addEventListener("progress", e => { if(e.lengthComputable) setUp(`${t("Đang gửi {name}…", { name: ck.name })} ${Math.floor(e.loaded / e.total * 100)}%`); });
      xhr.addEventListener("load", () => {
        let j = {};
        try{ j = JSON.parse(xhr.responseText); }catch{}
        if(xhr.status >= 200 && xhr.status < 300 && j.ok){
          if(conv) conv.closed = false;
          addMessages([j.message]);
          setOnline(statusEl.classList.contains("on"));
          resolve(true);
        }else{
          showErr(j.error || (xhr.status === 413 ? t("\"{name}\" lớn hơn 90 MB.", { name: ck.name }) : "Chưa gửi được tệp. Bạn thử lại nhé."));
          resolve(false);
        }
      });
      xhr.addEventListener("error", () => { showErr("Không kết nối được. Bạn kiểm tra mạng rồi thử lại."); resolve(false); });
      xhr.send(f);
    });
  }
  async function uploadFiles(list){
    const files = [...list];
    if(!files.length || !conv) return;
    if(uploading){ showErr("Đang gửi tệp trước, bạn chờ một chút nhé."); return; }
    uploading = true; showErr(""); attachBtn.disabled = true;
    try{ for(const f of files.slice(0, 10)) await uploadOne(f); }
    finally{ uploading = false; attachBtn.disabled = false; setUp(""); }
  }
  if(attachBtn && fileInput){
    attachBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => { const fl = [...fileInput.files]; fileInput.value = ""; uploadFiles(fl); });
    input.addEventListener("paste", e => {
      const fl = e.clipboardData && [...e.clipboardData.files];
      if(fl && fl.length){ e.preventDefault(); uploadFiles(fl); }
    });
    box.addEventListener("dragover", e => { if(conv && e.dataTransfer && [...e.dataTransfer.types].includes("Files")){ e.preventDefault(); box.classList.add("drop"); } });
    box.addEventListener("dragleave", e => { if(e.target === box || !box.contains(e.relatedTarget)) box.classList.remove("drop"); });
    box.addEventListener("drop", e => {
      box.classList.remove("drop");
      if(!conv || !e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault(); uploadFiles(e.dataTransfer.files);
    });
  }

  onLang(() => {
    if(shown.length){ log.replaceChildren(); shown.forEach(drawMessage); log.scrollTop = log.scrollHeight; }
    if(enabled) setOnline(statusEl.classList.contains("on"));
    setDot(unread);
    if(viewer) viewer.setAttribute("aria-label", t("Xem ảnh"));
  });

  if(token) poll();
  return { close(){ if(!box.hidden) open(false); } };
}

// Hai nút gọn "Zalo" và "Gmail" dưới khung chat: bấm để mở/đóng phần mã QR Zalo hoặc địa chỉ Gmail.
// Trên điện thoại "Soạn thư" mở app thư (mailto:, Android thường là Gmail); trên máy tính mở trang soạn thư Gmail.
function initAlt($){
  const pairs = [[$("cbZaloBtn"), $("cbZalo")], [$("cbMailBtn"), $("cbMail")]].filter(([b, p]) => b && p);
  for(const [btn, pop] of pairs){
    btn.addEventListener("click", () => {
      const show = pop.hidden;
      for(const [b, p] of pairs){ p.hidden = true; b.setAttribute("aria-expanded", "false"); }
      pop.hidden = !show; btn.setAttribute("aria-expanded", String(show));
      if(show) requestAnimationFrame(() => pop.scrollIntoView({ block: "nearest" }));
    });
  }
  const go = $("cbMailGo"), copy = $("cbMailCopy");
  if(go){
    const to = go.href.replace(/^mailto:/, "");
    const touch = matchMedia("(pointer: coarse)").matches;
    if(touch) go.removeAttribute("target");
    else go.href = "https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(to);
    if(copy) copy.addEventListener("click", async () => {
      try{ await navigator.clipboard.writeText(to); setText(copy, "Đã chép"); }
      catch{ const r = document.createRange(); r.selectNodeContents($("cbMail").querySelector(".ph")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); setText(copy, "Bấm giữ để chép"); }
      setTimeout(() => { setText(copy, "Chép địa chỉ"); }, 2200);
    });
  }
}
