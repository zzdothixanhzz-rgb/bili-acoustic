// =========================================================================
// Bili Acoustic — page behaviour
// Ported 1:1 from the Claude Artifact version (same logic, split into a
// module and a data file). Only the contact form (src/contact.js) calls
// /api/contact on our own Worker.
// =========================================================================
import { CATS, HOT, DOCS, COURSES, NEWS, STATE_LABEL, PREVIEW_PAGES } from "./data.js";
import { initContactForm } from "./contact.js";
import { initAccount } from "./account.js";
import { initReader } from "./reader.js";
import { initChat } from "./chat.js";
import { initCheckout } from "./checkout.js";
import { initPlayer } from "./player.js";
import { t, setText, vnd, fmtDay, article, onLang, initLang, restoreLang } from "./i18n.js";

const $ = s => document.querySelector(s);
const esc = s => s.replace(/&/g,"&amp;").replace(/</g,"&lt;");
let filter = "all", query = "";
const cart = [];
initLang(() => toast(t("Chưa tải được ngôn ngữ này. Kiểm tra mạng rồi thử lại.")));

let tt;
function toast(msg){ const el=$("#toast"); el.textContent=msg; el.hidden=false; clearTimeout(tt); tt=setTimeout(()=>el.hidden=true, 2600); }

/* ---------- gold-foil cover marks ---------- */
const G = "#e6cf9c";
function foil(cat, seed){
  let s = "";
  if(cat==="aut"){ // frequency response with limit band
    let d="M6 44", u="M6 30", l="M6 56";
    for(let x=6;x<=114;x+=3){ const f=(x-6)/108; const y=44 - 14*Math.exp(-((f-.12)**2)/.004) + 6*Math.sin(f*9+seed)*f + (f>.85?(f-.85)*90:0); d+=` L${x} ${y.toFixed(1)}`; u+=` L${x} ${(y-12).toFixed(1)}`; l+=` L${x} ${(y+12).toFixed(1)}`; }
    s=`<path d="${u}" fill="none" stroke="${G}" stroke-width=".6" stroke-dasharray="2 2" opacity=".7"/><path d="${l}" fill="none" stroke="${G}" stroke-width=".6" stroke-dasharray="2 2" opacity=".7"/><path d="${d}" fill="none" stroke="${G}" stroke-width="1.3"/>`;
  } else if(cat==="loa"){ // speaker cone, concentric
    for(let r=6;r<=30;r+=6) s+=`<circle cx="60" cy="40" r="${r}" fill="none" stroke="${G}" stroke-width="${r===30?1.3:.6}"/>`;
    s+=`<circle cx="60" cy="40" r="3" fill="${G}"/>`;
  } else if(cat==="fix"){ // polar pattern
    let d=""; for(let a=0;a<=360;a+=4){ const t=a*Math.PI/180, r=26*(.5+.5*Math.cos(t)); d+=(a?" L":"M")+(60+r*Math.sin(t)).toFixed(1)+" "+(42-r*Math.cos(t)).toFixed(1); }
    [10,20,30].forEach(r=> s+=`<circle cx="60" cy="42" r="${r}" fill="none" stroke="${G}" stroke-width=".5" opacity=".6"/>`);
    s+=`<line x1="60" y1="10" x2="60" y2="74" stroke="${G}" stroke-width=".5" opacity=".6"/><line x1="28" y1="42" x2="92" y2="42" stroke="${G}" stroke-width=".5" opacity=".6"/><path d="${d}Z" fill="none" stroke="${G}" stroke-width="1.3"/>`;
  } else if(cat==="thd"){ // harmonics spectrum
    [[20,46],[40,26],[60,16],[80,10],[100,6]].forEach(([x,h],i)=> s+=`<line x1="${x}" x2="${x}" y1="70" y2="${70-h-(i?0:10)}" stroke="${G}" stroke-width="${i?1:2}"/>`);
    s+=`<line x1="8" x2="112" y1="70.5" y2="70.5" stroke="${G}" stroke-width=".6"/>`;
  } else { // distribution with spec limits
    let d="M10 70"; for(let x=10;x<=110;x+=2){ const y=70-44*Math.exp(-((x-58)**2)/260); d+=` L${x} ${y.toFixed(1)}`; }
    s=`<line x1="22" x2="22" y1="16" y2="72" stroke="${G}" stroke-width=".7" stroke-dasharray="2 2"/><line x1="98" x2="98" y1="16" y2="72" stroke="${G}" stroke-width=".7" stroke-dasharray="2 2"/><path d="${d}" fill="none" stroke="${G}" stroke-width="1.3"/><line x1="8" x2="112" y1="70.5" y2="70.5" stroke="${G}" stroke-width=".6"/>`;
  }
  return `<svg viewBox="0 0 120 80" aria-hidden="true">${s}</svg>`;
}

/* ---------- chips ---------- */
function counts(cat){ return cat==="news" ? NEWS.length : DOCS.filter(d=>d.cat===cat).length; }
function renderChips(){
  const order=["all","aut","loa","fix","thd","data","news"];
  $("#chips").innerHTML = order.map(c => `<button class="chip" data-cat="${c}" aria-pressed="${filter===c}"${c==="all"?"":` aria-label="${t("Quầy {name}", {name:t(CATS[c].name)})}, ${counts(c)}"`}>${c==="all"?t("Toàn cảnh"):t(CATS[c].name)}${c==="all"?"":`<span class="n num" aria-hidden="true">${counts(c)}</span>`}</button>`).join("");
  const row=$("#chips"), on=row.querySelector('[aria-pressed="true"]');
  if(on && row.scrollWidth>row.clientWidth){
    const l=on.offsetLeft-row.offsetLeft, r=l+on.offsetWidth;
    if(l<row.scrollLeft+48 || r>row.scrollLeft+row.clientWidth-48) row.scrollLeft=l-(row.clientWidth-on.offsetWidth)/2;
  }
  railEdges();
}
/* Fade the edge of the chip row that has more chips hidden past it. */
function railEdges(){
  const row=$("#chips"), rail=row.parentElement, max=row.scrollWidth-row.clientWidth;
  rail.classList.toggle("more-l", row.scrollLeft>2);
  rail.classList.toggle("more-r", max>2 && row.scrollLeft<max-2);
}
$("#chips").addEventListener("scroll", railEdges, {passive:true});
addEventListener("resize", railEdges);
$("#chips").addEventListener("click", e => { const b=e.target.closest(".chip"); if(b) choose(b.dataset.cat); });

/* ---------- docs ---------- */
/* Tìm được bằng cả tiếng Việt lẫn ngôn ngữ đang hiện. */
const docText = d => [d.t, d.d, CATS[d.cat].name].flatMap(s => [s, t(s)]).join(" ").toLowerCase();
function renderDocs(){
  const q = query.trim().toLowerCase();
  const list = DOCS.filter(d => (filter==="all"||filter==="news"||d.cat===filter) && (!q || docText(d).includes(q)));
  $("#docGrid").innerHTML = list.length ? list.map(d => `
    <article class="doc">
      ${d.read ? `<button class="book real" data-read-doc="${d.id}" aria-label="${t("Đọc thử tài liệu {title}", {title:esc(t(d.t))})}"><img src="${d.read.cover}" alt="" loading="lazy"><span class="ribbon">${t("Đọc thử")}</span></button>` : `<div class="book" style="background:linear-gradient(160deg, color-mix(in srgb, var(--leather-${d.cat}) 80%, #fff 6%), var(--leather-${d.cat}) 55%, color-mix(in srgb, var(--leather-${d.cat}) 70%, #000))">
        <span class="pub">BILI ACOUSTIC</span>
        ${foil(d.cat, +d.id.slice(1))}
        <span class="ct">${esc(t(d.t))}</span>
        <span class="pg num">${t("{n} TRANG", {n:d.p})}</span>
      </div>`}
      <p class="meta">${esc(t(CATS[d.cat].name))} · ${esc(t(d.x))}</p>
      <h3>${esc(t(d.t))}</h3>
      <p class="desc">${esc(t(d.d))}</p>
      ${d.read ? `<button class="readlink" data-read-doc="${d.id}">${t("Đọc thử")}<span class="rl-long"> ${t("{n} trang đầu", {n:Math.min(PREVIEW_PAGES, d.read.pages)})}</span> →</button>` : ""}
      <div class="row"><span class="price num">${vnd(d.price)}</span><button class="btn sm line" data-add="${d.id}">${t("Thêm vào giỏ")}</button></div>
    </article>`).join("") : `<p class="empty">${t("Không có tài liệu khớp “{q}”. Thử từ khoá khác, ví dụ “THD” hoặc “GRR”.", {q:esc(query)})}</p>`;
  const scope = (filter==="all"||filter==="news") ? t("tất cả các quầy") : t("Quầy {name}", {name:t(CATS[filter].name)});
  $("#docStatus").innerHTML = t("Đang xem <b>{scope}</b> · <span class=\"num\">{n}</span> tài liệu", {scope, n:list.length}) + ((filter!=="all"&&filter!=="news")||q ? ` · <button class="linkish" id="resetF">${t("Xem tất cả")}</button>` : "");
}
$("#docStatus").addEventListener("click", e => { if(e.target.id==="resetF"){ setQuery(""); choose("all", false); } });
/* Header search (#q, desktop) and the docs-bar search (#q2, phones) share one query. */
function setQuery(v){ query=v; if($("#q").value!==v) $("#q").value=v; if($("#q2").value!==v) $("#q2").value=v; renderDocs(); }
$("#q").addEventListener("input", e => setQuery(e.target.value));
$("#q2").addEventListener("input", e => { setQuery(e.target.value); toListTop(); });
$("#q2").addEventListener("keydown", e => { if(e.key==="Enter") e.target.blur(); });

/* ---------- phone docs bar: sticky search + counter picker ---------- */
function renderDocCat(){
  const order=["all","aut","loa","fix","thd","data"], cur = filter==="news" ? "all" : filter;
  $("#docCat").innerHTML = order.map(c => `<option value="${c}"${c===cur?" selected":""}>${c==="all"?t("Tất cả quầy"):t(CATS[c].name)} (${c==="all"?DOCS.length:counts(c)})</option>`).join("");
}
$("#docCat").addEventListener("change", e => { choose(e.target.value, false); toListTop(); });
/* When the bar is stuck to the top, bring the first result into view after a change. */
function toListTop(){
  const bar=$("#docBar"), top=parseFloat(getComputedStyle(bar).top)||0;
  if(bar.getBoundingClientRect().top <= top+1) scrollTo({top: $("#docGrid").getBoundingClientRect().top + scrollY - top - bar.offsetHeight - 8});
}
function topbarH(){ document.documentElement.style.setProperty("--topbar-h", $(".topbar").offsetHeight+"px"); }
addEventListener("resize", topbarH); topbarH();

/* ---------- courses & news ---------- */
function renderCourses(){
$("#courseGrid").innerHTML = COURSES.map(c => `
  <article class="course ${c.state==="ended"?"ended":""}">
    <span class="pill ${c.state}">${t(STATE_LABEL[c.state])}</span>
    <h3>${esc(t(c.t))}</h3>
    <p class="desc">${esc(t(c.d))}</p>
    <dl class="facts"><dt>${t("Thời lượng")}</dt><dd>${t(c.dur)}</dd><dt>${t("Hình thức")}</dt><dd>${t(c.mode)}</dd><dt>${t("Khai giảng")}</dt><dd class="num">${fmtDay(c.start)}</dd></dl>
    <div class="row">${c.price ? `<span class="price num">${vnd(c.price)}</span><button class="btn sm" data-add="${c.id}">${t("Giữ chỗ")}</button>` : `<span class="status">${t("Tư liệu khoá học")}</span><a class="btn sm line" href="#lien-he">${t("Liên hệ")}</a>`}</div>
  </article>`).join("");
}
function renderNews(){
$("#newsList").innerHTML = NEWS.map(article).map(n => `<article><time class="num">${fmtDay(n.d)}</time><div><h3>${esc(n.t)}${n.free?`<span class="tag">${t("MIỄN PHÍ")}</span>`:""}</h3>${n.sum?`<p class="sum">${esc(n.sum)}</p>`:""}<a class="more" href="#tin-tuc/${n.id}" data-read="${n.id}">${t("Đọc tiếp")} →</a></div></article>`).join("");
}

/* ---------- news article view (#tin-tuc/<id>) ---------- */
let arLast, arId;
function fillArticle(){
  const n = article(NEWS.find(x=>x.id===arId));
  $("#arTitleBar").textContent = n.t; $("#arTitle").textContent = n.t; $("#arDate").textContent = fmtDay(n.d);
  $("#arContent").innerHTML = n.body;
  document.title = n.t + " · Bili Acoustic";
}
function openArticle(id){
  if(!NEWS.some(x=>x.id===id)) return false;
  if($("#article").hidden) arLast = document.activeElement;
  arId = id; fillArticle();
  $("#article").hidden = false; document.body.style.overflow = "hidden"; $("#arScroll").scrollTop = 0; $("#arClose").focus();
  return true;
}
function closeArticle(toHash){
  if($("#article").hidden) return;
  $("#article").hidden = true; document.body.style.overflow = ""; document.title = "Bili Acoustic";
  if(location.hash.startsWith("#tin-tuc/")) history.replaceState(null, "", toHash || "#tin-tuc");
  if(!toHash){ document.getElementById("tin-tuc").scrollIntoView({block:"start"}); arLast && arLast.focus && arLast.focus(); }
}
function routeArticle(){ const m = location.hash.match(/^#tin-tuc\/(.+)$/); if(m && openArticle(decodeURIComponent(m[1]))) return; closeArticle(); }
window.addEventListener("hashchange", routeArticle);
$("#arClose").onclick = () => closeArticle();
$("#article").addEventListener("click", e => { const a = e.target.closest("[data-ar-go]"); if(a){ e.preventDefault(); const h = a.getAttribute("href"); closeArticle(h); document.querySelector(h).scrollIntoView({block:"start"}); } });

/* ---------- cart ---------- */
function findItem(id){ return DOCS.find(d=>d.id===id) || COURSES.find(c=>c.id===id); }
function renderCart(){
  $("#cartCount").textContent = cart.length; $("#cartCount").hidden = !cart.length;
  $("#cartList").innerHTML = cart.length ? cart.map(id => { const it=findItem(id); return `<div class="ci"><span class="t">${esc(t(it.t))}</span><span class="p num">${vnd(it.price)}</span><span class="k">${id.startsWith("c")?t("KHOÁ HỌC"):t("TÀI LIỆU PDF")}</span><button data-rm="${id}">${t("Bỏ khỏi giỏ")}</button></div>`; }).join("") : `<p class="note">${t("Giỏ đang trống. Chọn một tài liệu và bấm “Thêm vào giỏ”.")}</p>`;
  $("#cartTotal").textContent = vnd(cart.reduce((s,id)=>s+findItem(id).price,0));
  $("#checkout").disabled = !cart.length; $("#checkout").style.opacity = cart.length?1:.5;
}
document.addEventListener("click", e => {
  const a = e.target.closest("[data-add]"); if(a){ const id=a.dataset.add; if(cart.includes(id)) toast(t("Món này đã có trong giỏ.")); else { cart.push(id); renderCart(); toast(t("Đã thêm: {title}", {title:t(findItem(id).t)})); } }
  const r = e.target.closest("[data-rm]"); if(r){ cart.splice(cart.indexOf(r.dataset.rm),1); renderCart(); $("#checkoutNote").hidden=true; }
});
function openCart(o){ $("#drawer").hidden=!o; $("#scrim").hidden=!o; if(o) $("#closeCart").focus(); }
$("#cartBtn").onclick=()=>openCart(true); $("#closeCart").onclick=()=>openCart(false); $("#scrim").onclick=()=>openCart(false);
$("#checkout").onclick=()=>{
  const note = $("#checkoutNote"); note.hidden = true;
  checkout.start(cart.slice(), {
    onCreated: () => { cart.length = 0; renderCart(); openCart(false); },
    onError: (msg, data) => {
      // Món đã có trong tài khoản thì bỏ khỏi giỏ cho khách đỡ phải tự bỏ.
      if(data && Array.isArray(data.owned)){ for(const id of data.owned){ const i = cart.indexOf(id); if(i >= 0) cart.splice(i, 1); } renderCart(); }
      setText(note, msg); note.hidden = false;
    },
  });
};
document.addEventListener("keydown", e => { if(e.key==="Escape"){ if(!$("#reader").hidden){ closeReader(); return; } if(!$("#article").hidden){ closeArticle(); return; } openCart(false); chat.close(); } });

/* ---------- document reader ---------- */
let rdObs, rdLast, rdDoc, rdPage = 1;
function rdCount(){ $("#rdCount").textContent = t("Trang {i} / {n} · đọc thử", {i:rdPage, n:Math.min(PREVIEW_PAGES, rdDoc.read.pages)}); }
function rdEnd(){
  const d = rdDoc, total = d.read.pages, n = Math.min(PREVIEW_PAGES, total);
  return `<span class="caps">${t("Hết phần đọc thử")}</span>
        <p>${t("Bạn vừa xem {n} trang đầu trong {total} trang. Sau khi mua, bộ tài liệu đầy đủ nằm trong mục <b>Sản phẩm của bạn</b> ở tài khoản để bạn đọc trên web hoặc tải về.", {n, total})}</p>
        <div class="rd-end-btns"><button class="btn sm line rd-add" type="button" data-add="${d.id}">${t("Thêm vào giỏ")} · ${vnd(d.price)}</button><button class="btn sm" type="button" data-rd-pay="${d.id}">${t("Thanh toán ngay")}</button><button class="btn sm line" type="button" data-rd-contact>${t("Liên hệ mua")}</button></div>`;
}
function openReader(id){
  const d = DOCS.find(x=>x.id===id); if(!d || !d.read) return;
  rdLast = document.activeElement; rdDoc = d; rdPage = 1;
  $("#rdTitle").textContent = t(d.t); $("#rdBuy").dataset.add = d.id;
  // Chỉ có ảnh của vài trang đầu trên trang công khai; bản đầy đủ chỉ khách đã mua đọc được (src/reader.js).
  const n = Math.min(PREVIEW_PAGES, d.read.pages);
  $("#rdPages").innerHTML = Array.from({length:n}, (_,i)=>`<img src="${d.read.dir}p-${String(i+1).padStart(2,"0")}.jpg" alt="${t("Trang {i}", {i:i+1})}" data-pg="${i+1}" loading="${i<2?"eager":"lazy"}" width="1000" height="1416">`).join("")
    + `<div class="rd-end">${rdEnd()}</div>`;
  rdCount();
  $("#reader").hidden = false; document.body.style.overflow = "hidden"; $("#rdPages").scrollTop = 0; $("#rdClose").focus();
  rdObs && rdObs.disconnect();
  rdObs = new IntersectionObserver(es => es.forEach(en => { if(en.isIntersecting){ rdPage = +en.target.dataset.pg; rdCount(); } }), {root:$("#rdPages"), threshold:.5});
  $("#rdPages").querySelectorAll("img").forEach(im => rdObs.observe(im));
}
function closeReader(){ $("#reader").hidden = true; document.body.style.overflow = ""; rdObs && rdObs.disconnect(); rdLast && rdLast.focus && rdLast.focus(); }
$("#rdClose").onclick = closeReader;
$("#rdPages").addEventListener("click", e => {
  const pay = e.target.closest("[data-rd-pay]");
  if(pay){
    // Thanh toán ngay: cho tài liệu vào giỏ rồi mở giỏ. Giỏ chỉ có món này thì bấm luôn "Thanh toán";
    // giỏ còn món khác thì để khách xem lại giỏ trước khi bấm.
    const id = pay.dataset.rdPay;
    if(!cart.includes(id)){ cart.push(id); renderCart(); }
    closeReader(); openCart(true);
    if(cart.length === 1) $("#checkout").click(); else { $("#checkout").focus(); toast(t("Giỏ còn món khác, bạn xem lại rồi bấm Thanh toán.")); }
    return;
  }
  if(!e.target.closest("[data-rd-contact]")) return;
  closeReader();
  const sel = $("#cf-service"); sel.value = "Mua tài liệu / khoá học"; sel.dispatchEvent(new Event("change", {bubbles:true}));
  document.getElementById("dat-lich").scrollIntoView({block:"start"});
});
document.addEventListener("click", e => { const r = e.target.closest("[data-read-doc]"); if(r) openReader(r.dataset.readDoc); });
$("#menuBtn").onclick=()=>{ const n=$("#nav"); n.classList.toggle("open"); $("#menuBtn").setAttribute("aria-expanded", n.classList.contains("open")); };
$("#nav").addEventListener("click", e => { if(e.target.tagName==="A") $("#nav").classList.remove("open"); });

/* ---------- showroom hotspots ---------- */
const LABEL = k => k==="all" ? t("Bàn trưng bày") : k==="desk" ? t("Quầy tư vấn") : t("Quầy {name}", {name:t(CATS[k].name)});
$("#hotspots").innerHTML = Object.entries(HOT).map(([k,poly]) =>
  `<polygon class="hot" data-cat="${k}" tabindex="0" role="button" aria-label="${LABEL(k)}" points="${poly.map(([x,y])=>(x*1800).toFixed(1)+","+(y*900).toFixed(1)).join(" ")}"/>`).join("");
const stage=$("#stage"), tip=$("#tip");
function act(k){ if(k==="desk"){ document.getElementById("dich-vu").scrollIntoView({block:"start"}); return; } choose(k, true); }
stage.addEventListener("click", e => { const h=e.target.closest(".hot"); if(h) act(h.dataset.cat); });
stage.addEventListener("keydown", e => { const h=e.target.closest(".hot"); if(h && (e.key==="Enter"||e.key===" ")){ e.preventDefault(); act(h.dataset.cat); } });
stage.addEventListener("mousemove", e => {
  const h=e.target.closest(".hot"); if(!h){ tip.hidden=true; return; }
  const k=h.dataset.cat;
  const sub = k==="all" ? t("Xem tất cả {n} tài liệu", {n:DOCS.length}) : k==="desk" ? t("Dịch vụ kỹ thuật và đặt lịch khảo sát") : k==="news" ? t("{n} bài mới nhất", {n:NEWS.length}) : t("{n} tài liệu đang bán", {n:counts(k)});
  tip.innerHTML=`<b>${LABEL(k)}</b>${sub}`; tip.hidden=false;
  tip.style.left=Math.min(e.clientX+16, innerWidth-256)+"px"; tip.style.top=(e.clientY+18)+"px";
});
stage.addEventListener("mouseleave", ()=> tip.hidden=true);
requestAnimationFrame(()=>{ stage.scrollLeft=(stage.scrollWidth-stage.clientWidth)/2; });

function choose(cat, scroll=true){
  filter = cat; renderChips(); renderDocs(); renderDocCat();
  document.querySelectorAll(".hot").forEach(h => h.classList.toggle("active", h.dataset.cat===cat && cat!=="all"));
  if(scroll) document.getElementById(cat==="news" ? "tin-tuc" : "tai-lieu").scrollIntoView({block:"start"});
}
renderChips(); renderDocs(); renderDocCat(); renderCourses(); renderNews(); renderCart();
/* Đổi ngôn ngữ: vẽ lại phần dựng bằng JavaScript, giữ nguyên bộ lọc, giỏ hàng và trang đang mở. */
onLang(() => {
  renderChips(); renderDocs(); renderDocCat(); renderCourses(); renderNews(); renderCart();
  document.querySelectorAll(".hot").forEach(h => h.setAttribute("aria-label", LABEL(h.dataset.cat)));
  tip.hidden = true;
  if(!$("#article").hidden) fillArticle();
  if(!$("#reader").hidden){
    $("#rdTitle").textContent = t(rdDoc.t); rdCount();
    $("#rdPages .rd-end").innerHTML = rdEnd();
    $("#rdPages").querySelectorAll("img").forEach(im => { im.alt = t("Trang {i}", {i:im.dataset.pg}); });
  }
  topbarH();
});
initContactForm();
const account = initAccount({ toast, reader: initReader() });
const chat = initChat();
const checkout = initCheckout({ toast, account });
account.setPayOpener(checkout.open);
initPlayer();
routeArticle();
restoreLang();
