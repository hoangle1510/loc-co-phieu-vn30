// Giao dịch khối ngoại (nhà đầu tư nước ngoài) 20 phiên gần nhất của từng mã – nguồn CafeF.
// Gọi: /api/foreign?syms=FPT,HPG,...  (tối đa 40 mã)
// Trả về: { "FPT": {d:"25/12/2026", n1, n5, n20 (giá trị mua ròng, tỷ đồng), own (% sở hữu), s5 (số phiên mua ròng / 5)}, ... }
const { isLoggedIn } = require('./_auth');
const SRC = 'https://cafef.vn/du-lieu/Ajax/PageNew/DataHistory/GDKhoiNgoai.ashx';
const TTL = 30 * 60 * 1000;            // nhớ tạm 30 phút
const cache = new Map();

const r1 = x => Math.round(x * 10) / 10;
async function fetchSym(sym) {
  const hit = cache.get(sym);
  if (hit && Date.now() - hit.t < TTL) return hit.data;
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(`${SRC}?Symbol=${encodeURIComponent(sym)}&StartDate=&EndDate=&PageIndex=1&PageSize=20`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctl.signal });
    const j = await r.json();
    const rows = (j && j.Data && j.Data.Data) || [];
    if (!rows.length) { cache.set(sym, { t: Date.now(), data: null }); return null; }
    const net = rows.map(x => (+x.GTDGRong || 0) / 1e9);     // tỷ đồng, phiên mới nhất trước
    const sum = n => net.slice(0, n).reduce((a, x) => a + x, 0);
    const data = { d: rows[0].Ngay, n1: r1(net[0]), n5: r1(sum(5)), n20: r1(sum(20)),
      own: rows[0].DangSoHuu != null ? +rows[0].DangSoHuu : null, s5: net.slice(0, 5).filter(x => x > 0).length };
    cache.set(sym, { t: Date.now(), data });
    return data;
  } finally { clearTimeout(tm); }
}

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  const syms = String((req.query && req.query.syms) || '').toUpperCase().split(',')
    .map(s => s.trim()).filter(s => /^[A-Z0-9]{3,4}$/.test(s)).slice(0, 40);
  const out = {};
  let i = 0;
  async function worker() { while (i < syms.length) { const s = syms[i++]; try { out[s] = await fetchSym(s); } catch (e) { out[s] = null; } } }
  await Promise.all(Array.from({ length: 8 }, worker));
  res.setHeader('Cache-Control', 'private, max-age=900');
  return res.status(200).json(out);
};
