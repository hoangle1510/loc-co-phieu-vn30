// Lấy báo cáo phân tích của các CTCK (tổng hợp bởi Simplize) trong 6 tháng gần nhất.
// Gọi: /api/reports?syms=FPT,HPG,...  (tối đa 40 mã)
const { isLoggedIn } = require('./_auth');
const SRC = 'https://api.simplize.vn/api/company/analysis-report/list';
const TTL = 3 * 3600 * 1000;          // nhớ tạm 3 giờ
const cache = new Map();               // sym -> {t, data}

function parseDate(s) { const [d, m, y] = String(s).split('/').map(Number); return Date.UTC(y, m - 1, d); }

async function fetchSym(sym) {
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.t < TTL) return hit.data;
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${SRC}?ticker=${encodeURIComponent(sym)}&page=0&size=30`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctl.signal });
    const j = await r.json();
    const since = Date.now() - 183 * 86400e3;
    const data = (j.data || [])
      .filter(x => parseDate(x.issueDate) >= since)
      .map(x => ({ d: x.issueDate, src: x.source, rec: x.recommend || '', tp: x.targetPrice || null, title: x.title, link: x.attachedLink }));
    cache.set(sym, { t: Date.now(), data });
    return data;
  } finally { clearTimeout(tm); }
}

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  const syms = String((req.query && req.query.syms) || '').toUpperCase().split(',')
    .map(s => s.trim()).filter(s => /^[A-Z0-9]{3,4}$/.test(s)).slice(0, 40);
  const out = {};
  // gọi song song 8 mã một lúc
  let i = 0;
  async function worker() { while (i < syms.length) { const s = syms[i++]; try { out[s] = await fetchSym(s); } catch (e) { out[s] = null; } } }
  await Promise.all(Array.from({ length: 8 }, worker));
  res.setHeader('Cache-Control', 'private, max-age=1800');
  return res.status(200).json(out);
};
