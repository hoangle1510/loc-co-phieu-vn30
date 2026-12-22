// Lấy rổ VN100 mới nhất (Vietcap, dự phòng SSI) – chạy trên máy chủ vì trình duyệt bị chặn
const { isLoggedIn } = require('./_auth');
const UA = { 'User-Agent': 'Mozilla/5.0' };

async function getJson(url, headers) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try { const r = await fetch(url, { headers: { ...UA, ...headers }, signal: ctl.signal }); return await r.json(); }
  finally { clearTimeout(tm); }
}
const ok = l => Array.isArray(l) && l.length >= 90 && l.every(s => /^[A-Z0-9]{3}$/.test(s));

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  let list = null;
  try {
    const j = await getJson('https://trading.vietcap.com.vn/api/price/symbols/getByGroup?group=VN100',
      { Origin: 'https://trading.vietcap.com.vn', Referer: 'https://trading.vietcap.com.vn/' });
    list = j.map(x => x.symbol);
  } catch (e) { }
  if (!ok(list)) {
    try {
      const j = await getJson('https://iboard-query.ssi.com.vn/stock/group/VN100',
        { Origin: 'https://iboard.ssi.com.vn', Referer: 'https://iboard.ssi.com.vn/' });
      list = j.data.map(x => x.stockSymbol);
    } catch (e) { }
  }
  if (!ok(list)) return res.status(502).json({ error: 'upstream' });
  res.setHeader('Cache-Control', 'private, max-age=3600');
  return res.status(200).json([...new Set(list)].sort());
};
