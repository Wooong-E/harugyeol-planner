const CACHE = "harugyeol-shell-v15";
self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const response = await fetch("/", { cache: "reload" });
  if (!response.ok) throw new Error("App shell unavailable");
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1]);
  await cache.addAll([...assets, "/manifest.webmanifest?v=4", "/favicon.ico?v=4", "/apple-touch-icon.png?v=4", "/icon-192.png?v=4", "/icon-512.png?v=4"]);
  await cache.put("/", response);
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith("harugyeol-shell-") && key !== CACHE).map(key => caches.delete(key)));
  await clients.claim();
})()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode !== "navigate" && !new URL(request.url).pathname.startsWith("/assets/")) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const result = await fetch(request);
      // Only cache the clean app shell. Never persist sign-in redirects or query strings.
      const url = new URL(request.url);
      if (result.ok && !result.redirected && !url.search &&
          (request.mode !== "navigate" || (url.pathname === "/" && result.headers.get("content-type")?.includes("text/html")))) {
        await cache.put(request.mode === "navigate" ? "/" : request, result.clone()).catch(() => {});
      }
      return result;
    } catch {
      return await cache.match(request.mode === "navigate" ? "/" : request) || Response.error();
    }
  })());
});
self.addEventListener("push", event => {
  let message;
  try { message = event.data?.json(); } catch { message = {}; }
  const date = typeof message?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(message.date) ? message.date : "";
  const tag = typeof message?.tag === "string" ? message.tag.slice(0, 80) : "harugyeol";
  event.waitUntil(self.registration.showNotification("하루결", {
    body: message?.test === true ? "이 기기의 테스트 알림이에요."
      : Number.isSafeInteger(message?.count) && message.count >= 0 ? "할 일 " + message.count + "건이 남아 있습니다."
      : "예정된 할 일을 확인하세요.",
    icon: "/icon-192.png?v=4",
    tag,
    data: { date },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("/", self.location.origin);
  const date = event.notification.data?.date;
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) url.searchParams.set("date", date);
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === url.origin);
    if (existing) {
      const navigated = await existing.navigate(url.href);
      if (navigated) return navigated.focus();
    }
    return clients.openWindow(url.href);
  })());
});
