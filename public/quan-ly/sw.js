// =========================================================================
// Bili Acoustic — service worker của app "Bili_Acoustics" (trang /quan-ly/ cài lên màn hình chính).
// Phạm vi: chỉ /quan-ly/. Không lưu dữ liệu khách vào bộ nhớ đệm.
//   - push: hiện thông báo khi khách nhắn trong khung trò chuyện (Worker gửi, xem worker/push.js).
//   - notificationclick: mở app đúng cuộc trò chuyện.
//   - fetch: trang /quan-ly/ luôn lấy mới từ mạng; mất mạng thì hiện một dòng báo.
// =========================================================================

const ICON = "/quan-ly/icon-192.png";
const BADGE = "/quan-ly/badge-96.png";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Bili_Acoustics</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0b0a09;color:#e6cf9c;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px">' +
    "<div><p>Điện thoại đang mất mạng.</p><p>Có mạng lại thì kéo xuống hoặc mở lại app.</p></div></body></html>",
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  )));
});

self.addEventListener("push", event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  const title = typeof d.title === "string" && d.title ? d.title : "Bili_Acoustics";
  const url = typeof d.url === "string" && d.url.startsWith("/quan-ly/") ? d.url : "/quan-ly/";
  event.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: typeof d.body === "string" ? d.body : "Có tin nhắn mới.",
      tag: typeof d.tag === "string" ? d.tag : undefined,
      renotify: Boolean(d.tag),
      icon: ICON,
      badge: BADGE,
      vibrate: [200, 100, 200],
      timestamp: Date.now(),
      data: { url },
    });
    // App đang mở: làm mới danh sách tin nhắn ngay.
    for (const c of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) c.postMessage({ type: "push", url });
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/quan-ly/";
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const app = list.find(c => new URL(c.url).pathname.startsWith("/quan-ly/"));
    if (app) {
      await app.focus();
      app.postMessage({ type: "open", url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
