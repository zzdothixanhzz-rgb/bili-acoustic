// =========================================================================
// Bili Acoustic — trò chuyện trực tiếp trong khung "Cần tư vấn trực tiếp?" (nút tròn góc phải).
// Gọi Worker /api/chat/* (worker/chat.js). Khách vãng lai giữ cuộc trò chuyện bằng mã ngẫu nhiên
// trong localStorage; khách đã đăng nhập thì cuộc trò chuyện còn gắn với tài khoản.
// Hỏi tin mới mỗi 4 giây khi khung đang mở, mỗi 45 giây khi đóng (để hiện chấm số tin chưa đọc),
// dừng hẳn khi thẻ trình duyệt bị ẩn. Nội dung tin nhắn chỉ hiển thị bằng textContent.
// =========================================================================

const KEY = "bili_chat_token";
const OPEN_MS = 4000, CLOSED_MS = 45000;

export function initChat(){
  const $ = id => document.getElementById(id);
  const box = $("chatbox"), fab = $("fab"), dot = $("fabDot"), log = $("cbLog");
  const startForm = $("cbStart"), sendForm = $("cbSend"), err = $("cbErr");
  const statusText = $("cbStatusText"), statusEl = $("cbStatus"), input = $("cb-msg");
  if(!box || !fab) return { close(){} };
  initAlt($);

  let token = null;
  try{ token = localStorage.getItem(KEY); }catch{}
  let conv = null, lastId = 0, timer = null, busy = false, loaded = false, enabled = true;

  const timeFmt = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit" });
  const stamp = ms => {
    const d = new Date(ms), today = new Date();
    return d.toDateString() === today.toDateString() ? timeFmt.format(d) : `${timeFmt.format(d)} · ${dayFmt.format(d)}`;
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

  function showErr(t){ err.textContent = t || ""; }

  function addMessages(list){
    for(const m of list){
      if(m.id <= lastId) continue;
      const row = document.createElement("div");
      row.className = "cb-msg " + (m.from === "owner" ? "them" : "me");
      const b = document.createElement("p");
      b.textContent = m.body;
      const t = document.createElement("span");
      t.className = "cb-t";
      t.textContent = (m.from === "owner" ? "Bili Acoustic · " : "") + stamp(m.at);
      row.append(b, t);
      log.append(row);
      lastId = m.id;
    }
    if(list.length) log.scrollTop = log.scrollHeight;
  }

  // Dòng trạng thái ngắn, một dòng, để phần trò chuyện có nhiều chỗ hơn.
  function setOnline(on){
    statusEl.classList.toggle("on", on);
    let t, tip;
    if(conv && conv.closed){ t = "Đã kết thúc · nhắn tiếp để mở lại"; tip = "Cuộc trò chuyện đã kết thúc. Bạn nhắn tiếp thì bên mình vẫn nhận được."; }
    else if(on){ t = "Đang trực tuyến"; tip = "Bili Acoustic đang trực tuyến, sẽ trả lời bạn ngay."; }
    else if(conv){ t = "Đang vắng · tin đã lưu, quay lại để xem trả lời"; tip = "Bên mình chưa trực tuyến. Tin nhắn đã được lưu, bạn quay lại trang này để xem trả lời."; }
    else{ t = "Trả lời trong giờ làm việc"; tip = "Nhắn ngay tại đây, bên mình trả lời trong giờ làm việc."; }
    statusText.textContent = t; statusEl.title = tip;
  }

  function render(){
    const has = Boolean(conv);
    log.hidden = !has; sendForm.hidden = !has || !enabled; startForm.hidden = has || !enabled;
  }

  function setDot(n){
    dot.hidden = !n;
    dot.textContent = n > 9 ? "9+" : String(n || "");
    fab.setAttribute("aria-label", n ? `Cần tư vấn trực tiếp? ${n} tin nhắn mới` : "Cần tư vấn trực tiếp?");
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
        if(!enabled){ statusText.textContent = "Đang thiết lập · nhắn Zalo hoặc email giúp bên mình"; render(); return; }
        if(data.conversation){
          if(conv && conv.id !== data.conversation.id){ log.replaceChildren(); lastId = 0; }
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
      try{ await navigator.clipboard.writeText(to); copy.textContent = "Đã chép"; }
      catch{ const r = document.createRange(); r.selectNodeContents($("cbMail").querySelector(".ph")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); copy.textContent = "Bấm giữ để chép"; }
      setTimeout(() => { copy.textContent = "Chép địa chỉ"; }, 2200);
    });
  }
}
