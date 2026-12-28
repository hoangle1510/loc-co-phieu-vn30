// Thông tin doanh nghiệp cho bộ lọc: ngành (ICB cấp 2), tên ngắn, vốn hóa, P/E, P/B, ROE (4 quý gần nhất) – nguồn Vietcap.
// Gọi: /api/info  → { "FPT": ["Công nghệ Thông tin","FPT Corp",72345,18.2,4.1,27.5], ... }
//   [ngành, tên ngắn, vốn hóa (tỷ đồng), P/E, P/B, ROE %, tên đầy đủ, sàn (HSX/HNX/UPCOM)] – thiếu số liệu thì null
const { isLoggedIn } = require('./_auth');
const VC = 'https://iq.vietcap.com.vn/api/iq-insight-service/v1/screening/paging';
const TTL = 6 * 3600 * 1000;           // nhớ tạm 6 giờ
let memo = null;

const EXS = [{ type: 'value', value: 'hsx' }, { type: 'value', value: 'hnx' }, { type: 'value', value: 'upcom' }];
const RANGE = [{ type: 'range', from: -1e7, to: 1e7 }];

async function page(p, metrics) {
  const filter = [{ name: 'exchange', conditionOptions: EXS }];
  if (metrics) for (const n of metrics) filter.push({ name: n, conditionOptions: RANGE });
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(VC, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({ page: p, pageSize: 500, sortFields: ['marketCap'], sortOrders: ['DESC'], filter })
    });
    const j = await r.json();
    return j.data.content || [];
  } finally { clearTimeout(tm); }
}
const n1 = x => (x == null || !isFinite(x)) ? null : Math.round(x * 10) / 10;

async function build() {
  // 1) danh sách mọi mã: ngành, tên, vốn hóa (4 trang × 500 mã)
  // 2) mã có đủ P/E, P/B, ROE (mã lỗ / thiếu số liệu sẽ không có trong lượt này)
  const [a, b] = await Promise.all([
    Promise.all([0, 1, 2, 3].map(p => page(p).catch(() => []))),
    Promise.all([0, 1, 2, 3].map(p => page(p, ['ttmPe', 'ttmPb', 'ttmRoe']).catch(() => [])))
  ]);
  const out = {};
  for (const x of a.flat()) {
    if (!x || !x.ticker) continue;
    out[x.ticker] = [x.viSector || null, x.viOrganShortName || null, x.marketCap ? Math.round(x.marketCap / 1e9) : null, null, null, null, x.viOrganName || null, x.exchange || null];
  }
  for (const x of b.flat()) {
    if (!x || !x.ticker) continue;
    const o = out[x.ticker] || (out[x.ticker] = [x.viSector || null, x.viOrganShortName || null, x.marketCap ? Math.round(x.marketCap / 1e9) : null, null, null, null, x.viOrganName || null, x.exchange || null]);
    o[3] = x.ttmPe > 0 ? n1(x.ttmPe) : null; o[4] = x.ttmPb > 0 ? n1(x.ttmPb) : null; o[5] = n1(x.ttmRoe);   // P/E, P/B = 0: thiếu số liệu
  }
  if (Object.keys(out).length < 300) throw new Error('short');
  return out;
}

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  try {
    if (!memo || Date.now() - memo.t > TTL) memo = { t: Date.now(), data: await build() };
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.status(200).json(memo.data);
  } catch (e) {
    if (memo) return res.status(200).json(memo.data);
    return res.status(502).json({ error: 'upstream' });
  }
};
