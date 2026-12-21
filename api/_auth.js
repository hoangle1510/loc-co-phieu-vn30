// Kiểm tra đăng nhập bằng mật khẩu chung (biến môi trường SITE_PASSWORD trên Vercel)
const crypto = require('crypto');
const COOKIE = 'lcp_auth';

function token(pw) {
  return crypto.createHash('sha256').update('loc-co-phieu|' + pw).digest('hex');
}
function getCookie(req, name) {
  const all = (req.headers.cookie || '').split(';').map(s => s.trim());
  const hit = all.find(s => s.startsWith(name + '='));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}
function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function isLoggedIn(req) {
  const pw = process.env.SITE_PASSWORD;
  if (!pw) return true;   // chưa đặt mật khẩu = trang mở cho mọi người
  return same(getCookie(req, COOKIE), token(pw));
}

module.exports = { COOKIE, token, same, isLoggedIn };
