// Đăng ký / hủy nhận thông báo trên điện thoại.
//   GET  /api/push                 → { key: <khóa công khai VAPID>, ready: true/false }
//   POST /api/push {sub:{...}}     → lưu đăng ký + gửi 1 thông báo thử
//   POST /api/push {unsub:endpoint}→ xóa đăng ký
const crypto = require('crypto');
const webpush = require('web-push');
const { isLoggedIn } = require('./_auth');
const { kv, ready } = require('./_kv');

// chỉ nhận địa chỉ của các dịch vụ thông báo chính thức (Apple, Google, Mozilla, Microsoft)
const HOSTS = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com', 'googleapis.com'];
const okEndpoint = u => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some(h => x.hostname === h || x.hostname.endsWith('.' + h)); } catch (e) { return false; } };
const idOf = ep => crypto.createHash('sha256').update(ep).digest('hex').slice(0, 32);
const configured = () => ready() && !!process.env.VAPID_PUBLIC_KEY && !!process.env.VAPID_PRIVATE_KEY;

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ key: process.env.VAPID_PUBLIC_KEY || null, ready: configured() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!configured()) return res.status(503).json({ error: 'not-configured' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ error: 'body' });
  try {
    if (b.unsub) {
      if (typeof b.unsub === 'string') await kv('HDEL', 'subs', idOf(b.unsub));
      return res.status(200).json({ ok: true });
    }
    const s = b.sub;
    if (!s || !okEndpoint(s.endpoint) || !s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string' ||
        s.keys.p256dh.length > 200 || s.keys.auth.length > 100 || s.endpoint.length > 1000) return res.status(400).json({ error: 'sub' });
    if ((await kv('HLEN', 'subs')) >= 500) return res.status(429).json({ error: 'full' });
    const sub = { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
    await kv('HSET', 'subs', idOf(sub.endpoint), JSON.stringify(sub));
    let test = false;
    try {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://loc-co-phieu.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
      await webpush.sendNotification(sub, JSON.stringify({ title: '🔔 Đã bật thông báo',
        body: 'Mỗi ngày giao dịch (khoảng 15:00–16:00) app sẽ báo khi có mã mới đạt từ 70 điểm.', url: '/', tag: 'welcome' }), { TTL: 3600 });
      test = true;
    } catch (e) {}
    return res.status(200).json({ ok: true, test });
  } catch (e) {
    return res.status(500).json({ error: 'server' });
  }
};
