// Thử tình huống khách mở trang đúng vài giây Cloudflare đang chuyển sang bản mới:
// HTML đã là bản mới nhưng file js/css của bản đó chưa có (404).
// Chạy sau `npm run build`: node scripts/check-deploy-gap.mjs (cần Chrome; CHROME_PATH nếu không phải google-chrome).
// Trang chạy thật bằng `wrangler dev`; một proxy nhỏ đứng trước, trong lúc "đang chuyển bản"
// đổi tên file js/css thành tên không tồn tại, nên 404 và header là của chính Worker.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SITE = 8791, PROXY = 8792;
const BUILT = /^\/(assets|static)\//;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const children = [];
let gap = false, failed = 0;

function report(ok, what, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${what}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed++;
}
async function until(fn, ms) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await sleep(250);
  }
}

const proxy = createServer(async (req, res) => {
  const path = gap && BUILT.test(req.url) ? req.url.replace(/[^/]+$/, "chua-co-$&") : req.url;
  try {
    const r = await fetch(`http://127.0.0.1:${SITE}${path}`, { redirect: "manual" });
    const headers = {};
    for (const k of ["content-type", "cache-control", "etag", "location"]) if (r.headers.has(k)) headers[k] = r.headers.get(k);
    res.writeHead(r.status, headers);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch { res.writeHead(502).end(); }
});

async function openChrome() {
  const dir = mkdtempSync(join(tmpdir(), "bili-gap-"));
  children.push(spawn(process.env.CHROME_PATH || "google-chrome",
    ["--headless=new", "--no-sandbox", "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank"], { stdio: "ignore" }));
  const portFile = join(dir, "DevToolsActivePort");
  if (!await until(async () => existsSync(portFile), 20000)) throw new Error("Chrome không mở được");
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  return async () => {
    const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
    let id = 0; const wait = new Map();
    ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result); wait.delete(m.id); };
    const send = (method, params = {}) => new Promise(r => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
    const count = async sel => (await send("Runtime.evaluate", { expression: `document.querySelectorAll(${JSON.stringify(sel)}).length`, returnByValue: true }))?.result?.value;
    return {
      go: () => send("Page.navigate", { url: `http://127.0.0.1:${PROXY}/` }),
      ready: () => count("#newsList"),
      full: async () => (await count("#docGrid .doc")) > 0 && (await count("#newsList article")) > 0,
    };
  };
}

try {
  children.push(spawn("npx", ["wrangler", "dev", "--ip", "127.0.0.1", "--port", String(SITE)], { stdio: "ignore", detached: true, env: { ...process.env, CI: "1" } }));
  if (!await until(async () => (await fetch(`http://127.0.0.1:${SITE}/`)).ok, 90000)) throw new Error("wrangler dev không chạy được");
  await new Promise(r => proxy.listen(PROXY, "127.0.0.1", r));

  const dir = existsSync("dist/static") ? "static" : "assets";
  const js = readdirSync(`dist/${dir}`).find(f => /^main-.*\.js$/.test(f));
  const good = await fetch(`http://127.0.0.1:${SITE}/${dir}/${js}`);
  report(good.status === 200 && /immutable/.test(good.headers.get("cache-control")), "File có thật vẫn được lưu lâu", `${good.status}, ${good.headers.get("cache-control")}`);
  const bad = await fetch(`http://127.0.0.1:${SITE}/${dir}/chua-co-${js}`);
  report(bad.status === 404 && bad.headers.get("cache-control") === "no-store", "File chưa có: lỗi 404 không bị lưu", `${bad.status}, ${bad.headers.get("cache-control")}`);

  const newTab = await openChrome();

  gap = true;
  let tab = await newTab();
  await tab.go(); await until(tab.ready, 10000); await sleep(1500);
  report(!await tab.full(), "Dựng lại được lỗi: mở lúc đang chuyển bản thì danh sách trống");
  gap = false;
  await tab.go();
  report(await until(tab.full, 8000), "Mở lại sau khi chuyển xong: đủ tài liệu và tin tức");

  gap = true;
  // Trình duyệt mới, chưa lưu gì: chỉ mở một lần rồi để yên.
  tab = await (await openChrome())();
  await tab.go(); await until(tab.ready, 10000); await sleep(1500);
  gap = false;
  report(await until(tab.full, 25000), "Khách để yên: trang tự đầy lại khi chuyển xong");
} catch (err) {
  report(false, "Không chạy được phép thử", err.message);
} finally {
  for (const c of children) { try { c.spawnargs[0] === "npx" ? process.kill(-c.pid) : c.kill(); } catch { /* đã tắt */ } }
}
process.exit(failed ? 1 : 0);
