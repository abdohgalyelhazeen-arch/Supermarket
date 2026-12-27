const HOSTS = [location.host, "www.gstatic.com", "cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];
const FILES = ["./", "style.css", "app.js?v=2", "icon.png", "manifest.json",
  "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js",
  ...["app", "auth", "firestore"].map((n) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${n}.js`)];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open("v1").then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || !HOSTS.includes(new URL(e.request.url).host)) return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    if (res.ok || res.type === "opaque") caches.open("v1").then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request)));
});
