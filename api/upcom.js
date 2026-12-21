// Lấy 30 mã vốn hóa lớn nhất UPCoM từ Vietcap (chạy trên máy chủ Vercel, không bị chặn như trình duyệt)
const { isLoggedIn } = require('./_auth');
const VC = 'https://iq.vietcap.com.vn/api/iq-insight-service/v1/screening/paging';

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  try {
    const r = await fetch(VC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
      body: JSON.stringify({
        page: 0, pageSize: 30, sortFields: ['marketCap'], sortOrders: ['DESC'],
        filter: [{ name: 'exchange', conditionOptions: [{ type: 'value', value: 'upcom' }] }]
      })
    });
    const j = await r.json();
    const list = j.data.content.map(x => ({ sym: x.ticker, cap: x.marketCap }));
    if (list.length < 20) throw new Error('short');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return res.status(200).json(list);
  } catch (e) {
    return res.status(502).json({ error: 'upstream' });
  }
};
