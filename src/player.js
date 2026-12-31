// =========================================================================
// Bili Acoustic — bấm vào cặp loa tháp trên ảnh showroom để phát nhạc / video trong cửa sổ nổi.
//
//   Lần bấm đầu (loa nào cũng được): mở cửa sổ và phát ngay bài đang tới lượt.
//   Cửa sổ đang mở: loa phải = bài tiếp theo, loa trái = bài trước đó. Hết bài tự sang bài sau, hết danh sách quay lại đầu.
//   Cửa sổ kéo đi được bằng chuột hoặc ngón tay (nắm chỗ nào cũng được trừ nút), kéo góc để phóng to / thu nhỏ.
//
// Cố ý KHÔNG có chú thích nào trên màn hình về việc bấm loa hay phóng to: chủ trang muốn khách tự khám phá.
// Chỉ có nhãn cho trình đọc màn hình (aria-label), không dùng title vì title hiện chữ khi rê chuột.
// Danh sách bài do chủ trang cài ở /quan-ly/ (worker/tracks.js). Chưa có bài nào thì loa không bấm được.
// =========================================================================

import { t, setText, onLang } from "./i18n.js";

// Vùng bấm quanh từng loa, theo ảnh showroom.jpg 1800 x 900. Rộng hơn thân loa một chút để ngón tay bấm trúng
// trên điện thoại (ở đó ảnh chỉ rộng 760px), nhưng không lấn sang tủ sách hai bên và quầy tư vấn ở giữa.
const SPEAKERS = [
  { step: -1, label: "Loa bên trái", points: "684,400 772,400 772,570 684,570" },
  { step: 1, label: "Loa bên phải", points: "1028,400 1116,400 1116,570 1028,570" },
];
const EDGE = 8, MIN_W = 220;

const $ = id => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
const clock = s => { s = Math.floor(s) || 0; const m = Math.floor(s / 60), r = String(s % 60).padStart(2, "0"); return m < 60 ? `${m}:${r}` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${r}`; };

export async function initPlayer(){
  let list = [];
  try{ const r = await fetch("/api/tracks"); if(r.ok) list = (await r.json()).tracks || []; }catch{}
  if(!list.length) return;

  const box = $("player"), stage = $("mpStage"), media = $("mpMedia"), seek = $("mpSeek"), playBtn = $("mpPlay");
  let cur = -1, dir = 1, errors = 0;

  /* ---------- loa trên ảnh ---------- */
  const svg = $("hotspots");
  svg.insertAdjacentHTML("beforeend", SPEAKERS.map(s => `<polygon class="spk" data-step="${s.step}" tabindex="0" role="button" points="${s.points}"/>`).join(""));
  const spks = [...svg.querySelectorAll(".spk")];
  const press = el => { if(box.hidden) open(); else step(Number(el.dataset.step)); };
  spks.forEach(el => {
    el.addEventListener("click", () => press(el));
    el.addEventListener("keydown", e => { if(e.key === "Enter" || e.key === " "){ e.preventDefault(); press(el); } });
  });

  /* ---------- phát ---------- */
  function open(){
    box.hidden = false;
    place();
    if(cur < 0) load(0); else play();
  }
  function load(i){
    cur = (i + list.length) % list.length;
    box.classList.remove("video");
    seek.value = 0; paintTime();
    setText($("mpTitle"), ""); $("mpTitle").textContent = list[cur].title;
    media.src = `/api/tracks/${list[cur].id}`;
    if("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: list[cur].title, artist: "Bili Acoustic" });
    play();
  }
  function play(){ media.play().catch(() => {}); } // lỗi tải do sự kiện error lo; bị trình duyệt chặn thì nút Phát vẫn hiện
  function step(d){ dir = d; errors = 0; load(cur + d); }
  function toggle(){ if(media.paused) play(); else media.pause(); }
  function close(){ media.pause(); box.hidden = true; }

  function paintPlay(){
    const on = !media.paused;
    box.classList.toggle("on", on);
    playBtn.setAttribute("aria-label", t(on ? "Dừng" : "Phát"));
  }
  function paintTime(){
    const d = Number.isFinite(media.duration) ? media.duration : 0;
    if(d && !seeking) seek.value = media.currentTime / d * 1000;
    seek.style.setProperty("--p", seek.value / 10 + "%");
    const text = d ? `${clock(seeking ? seek.value / 1000 * d : media.currentTime)} / ${clock(d)}` : "";
    $("mpTime").textContent = text; seek.setAttribute("aria-valuetext", text);
  }
  let seeking = false;
  seek.addEventListener("input", () => { seeking = true; paintTime(); });
  seek.addEventListener("change", () => { seeking = false; if(Number.isFinite(media.duration)) media.currentTime = seek.value / 1000 * media.duration; paintTime(); });

  media.addEventListener("play", paintPlay);
  media.addEventListener("pause", paintPlay);
  media.addEventListener("playing", () => { errors = 0; box.classList.remove("wait"); });
  media.addEventListener("waiting", () => box.classList.add("wait"));
  media.addEventListener("loadstart", () => box.classList.add("wait"));
  media.addEventListener("canplay", () => box.classList.remove("wait"));
  media.addEventListener("timeupdate", paintTime);
  media.addEventListener("durationchange", paintTime);
  // File mp4 / webm có thể chỉ có tiếng: có hình thật mới hiện khung hình, còn lại hiện mặt loa.
  media.addEventListener("resize", () => box.classList.toggle("video", media.videoWidth > 0));
  media.addEventListener("loadedmetadata", () => box.classList.toggle("video", media.videoWidth > 0));
  media.addEventListener("ended", () => { dir = 1; load(cur + 1); });
  media.addEventListener("error", () => {
    box.classList.remove("wait");
    // Bài hỏng thì bỏ qua, đi tiếp theo chiều khách đang bấm; hỏng hết cả danh sách thì dừng và báo.
    if(++errors < list.length) load(cur + dir);
    else { errors = 0; media.pause(); paintPlay(); setText($("mpTitle"), "Chưa phát được. Bạn thử lại sau nhé."); }
  });

  playBtn.addEventListener("click", () => { if(media.error) load(cur); else toggle(); });
  $("mpPrev").addEventListener("click", () => step(-1));
  $("mpNext").addEventListener("click", () => step(1));
  $("mpClose").addEventListener("click", close);
  if("mediaSession" in navigator){
    navigator.mediaSession.setActionHandler("previoustrack", () => step(-1));
    navigator.mediaSession.setActionHandler("nexttrack", () => step(1));
  }

  /* ---------- vị trí và cỡ cửa sổ ---------- */
  let x = 0, y = 0, w = 0, moved = false;
  const viewW = () => document.documentElement.clientWidth, viewH = () => innerHeight;
  const barH = () => box.offsetHeight - stage.offsetHeight;
  const heightOf = width => width * 9 / 16 + barH();
  const widthFor = height => (height - barH()) * 16 / 9;

  function apply(){
    w = clamp(w, MIN_W, Math.min(viewW() - 2 * EDGE, widthFor(viewH() - 2 * EDGE)));
    box.style.width = w + "px";
    x = clamp(x, EDGE, viewW() - EDGE - w);
    y = clamp(y, EDGE, viewH() - EDGE - heightOf(w));
    box.style.left = x + "px"; box.style.top = y + "px";
  }
  // Chỗ đầu tiên: góc dưới bên trái, chừa nút trò chuyện ở góc phải.
  function place(){
    if(!moved){ w = Math.min(360, viewW() - 110); box.style.width = w + "px"; x = 20; y = viewH() - 20 - heightOf(w); }
    apply();
  }
  addEventListener("resize", () => { if(!box.hidden) place(); });

  box.addEventListener("pointerdown", e => {
    if(e.button || !e.isPrimary || e.target.closest("button, input")) return;
    const corner = e.target.dataset.corner || "", onStage = stage.contains(e.target);
    const s = { px: e.clientX, py: e.clientY, x, y, w, h: heightOf(w) };
    let dragged = false;
    const move = ev => {
      if(ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - s.px, dy = ev.clientY - s.py;
      if(!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = moved = true;
      if(!corner){ x = s.x + dx; y = s.y + dy; apply(); return; }
      // Kéo góc: góc đối diện đứng yên, khung hình luôn 16:9, không vượt mép màn hình.
      const left = corner.includes("w"), top = corner.includes("n");
      const byX = left ? -dx : dx, byY = (top ? -dy : dy) * 16 / 9;
      const roomX = left ? s.x + s.w - EDGE : viewW() - EDGE - s.x;
      const roomY = widthFor(top ? s.y + s.h - EDGE : viewH() - EDGE - s.y);
      w = clamp(s.w + (Math.abs(byX) > Math.abs(byY) ? byX : byY), MIN_W, Math.max(MIN_W, Math.min(roomX, roomY)));
      x = left ? s.x + s.w - w : s.x;
      y = top ? s.y + s.h - heightOf(w) : s.y;
      apply();
    };
    const end = ev => {
      if(ev.pointerId !== e.pointerId) return;
      box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", end); box.removeEventListener("pointercancel", end);
      box.classList.remove("drag");
      if(ev.type === "pointerup" && !dragged && onStage && !corner) toggle(); // chạm vào khung hình: phát / dừng
    };
    box.setPointerCapture(e.pointerId);
    box.classList.add("drag");
    box.addEventListener("pointermove", move); box.addEventListener("pointerup", end); box.addEventListener("pointercancel", end);
  });

  const labels = () => { spks.forEach((el, i) => el.setAttribute("aria-label", t(SPEAKERS[i].label))); paintPlay(); };
  onLang(labels); labels();
}
