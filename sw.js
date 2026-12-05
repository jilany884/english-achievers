// English Achievers – service worker
// Always loads the newest files from the internet (so updates reach
// testers at once). Only when the phone is offline does it show a
// small "You are offline" page.
const OFFLINE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline</title></head>
<body style="margin:0;font-family:Arial,sans-serif;background:#111A30;color:#fff;
display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center">
<div style="padding:24px"><div style="font-size:48px">📶</div>
<h2>You are offline</h2>
<p style="color:#C8D0E4">English Achievers needs the internet.<br>Please connect and try again.</p>
<button onclick="location.reload()" style="margin-top:12px;padding:12px 20px;border:0;
border-radius:10px;background:#C9A45C;color:#111A30;font-weight:bold;font-size:15px">Try again</button>
</div></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const req = event.request;
  // Only page loads are handled; Firebase, audio, video etc. go straight through
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(() => new Response(OFFLINE_HTML, {
      headers: { "Content-Type": "text/html; charset=utf-8" }
    }))
  );
});

// ===== Phone notifications (sent by the GitHub job through Firebase) =====
self.addEventListener("push", event => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch (e) { p = { data: { title: "English Achievers", body: event.data ? event.data.text() : "" } }; }
  const d = p.data || p.notification || p;
  const title = d.title || "English Achievers";
  event.waitUntil(self.registration.showNotification(title, {
    body: d.body || "",
    icon: "icons/icon-192.png",
    badge: "icons/icon-192.png",
    tag: d.tag || undefined,
    data: { page: d.page || "dashboard" }
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const page = (event.notification.data && event.notification.data.page) || "dashboard";
  const url = new URL("./?go=" + encodeURIComponent(page), self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (c.url.startsWith(self.registration.scope)) {
        c.postMessage({ eaGo: page });
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
