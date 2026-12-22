// Service Worker Dastyor: показывает пуш-уведомления на телефоне, даже когда сайт закрыт
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let p = {};
  try { p = event.data ? event.data.json() : {}; } catch { p = { title: "Dastyor", body: event.data && event.data.text() }; }
  const data = p.data || {};
  let url = "/app/notifications";
  if (data.conversation_id) url = "/app/chats/" + data.conversation_id;
  else if (data.task_id) url = "/app";

  event.waitUntil(self.registration.showNotification(p.title || "Dastyor", {
    body: p.body || "",
    icon: "/static/icons/icon.svg",
    badge: "/static/icons/icon.svg",
    tag: data.conversation_id ? "chat-" + data.conversation_id : undefined,
    renotify: !!data.conversation_id,
    vibrate: [200, 100, 200],
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/app";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (/^\/(app|admin)(\/|$)/.test(new URL(c.url).pathname)) { await c.focus(); return c.navigate(url); }
    }
    return self.clients.openWindow(url);
  })());
});
