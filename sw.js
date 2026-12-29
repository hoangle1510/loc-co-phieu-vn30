// Service worker: chỉ để nhận thông báo (không lưu trang vào bộ nhớ đệm)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Lọc cổ phiếu', {
    body: d.body || '', icon: '/icon-192.png?v=2', badge: '/icon-192.png?v=2', tag: d.tag || 'alert',
    data: { url: d.url || '/', sym: d.sym || null }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {}, url = new URL(d.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    const w = ws[0];
    if (w) { if (d.sym) w.postMessage({ open: d.sym }); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
