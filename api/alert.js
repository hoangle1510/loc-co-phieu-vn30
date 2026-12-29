// Thông báo hằng ngày: mã MỚI đạt từ 70 điểm (hôm nay ≥ 70, phiên trước < 70).
// Vercel Cron gọi /api/alert mỗi ngày làm việc (xem "crons" trong vercel.json), kèm header Authorization: Bearer <CRON_SECRET>.
// /api/alert?dry=1 → chỉ tính và trả kết quả (không gửi, không cần khóa). &force=1 (cần khóa) → gửi lại dù hôm nay đã gửi.
const webpush = require('web-push');
const { kv, ready } = require('./_kv');
const { vnDate, upTo, marketAbove, score } = require('./_score');
const L = require('./_lists');

const API = 'https://histdatafeed.vps.com.vn/tradingview/history';
const VC = 'https://iq.vietcap.com.vn/api/iq-insight-service/v1/screening/paging';
const GROUPS = [
  { g: 'PRIME', name: 'HOSE Prime', index: 'VN100' },
  { g: 'STD', name: 'HOSE Standard', index: 'VNINDEX' },
  { g: 'UPCOM', name: 'UPCoM', index: 'UPCOMINDEX' }
];
let memo = null;   // kết quả tính gần nhất (10 phút)

async function getJSON(url, opt = {}, ms = 12000) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal: ctl.signal }); return await r.json(); } finally { clearTimeout(tm); }
}
async function hist(sym) {
  const to = Math.floor(Date.now() / 1000), from = to - 420 * 86400;
  for (let k = 0; k < 2; k++) {
    try {
      const j = await getJSON(`${API}?symbol=${sym}&resolution=D&from=${from}&to=${to}`, {}, 10000);
      if (j.s === 'ok' && j.t && j.t.length >= 60) return { t: j.t, o: j.o, h: j.h, l: j.l, c: j.c, v: j.v };
      return null;
    } catch (e) { /* thử lại 1 lần */ }
  }
  return null;
}
async function vcTop(ex, size) {
  const j = await getJSON(VC, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({ page: 0, pageSize: size, sortFields: ['marketCap'], sortOrders: ['DESC'],
      filter: [{ name: 'exchange', conditionOptions: [{ type: 'value', value: ex }] }] })
  });
  return j.data.content;
}
// danh sách mã: giống trang (Prime cố định; Standard = 50 mã HOSE ngoài Prime vốn hóa lớn nhất; UPCoM 30)
async function lists() {
  const prime = new Set(L.PRIME);
  let std = L.STD_FB, up = L.UPCOM_FB;
  try {
    const l = (await vcTop('hsx', 500)).filter(x => /^[A-Z0-9]{3}$/.test(x.ticker) && !prime.has(x.ticker) && x.marketCap > 0).slice(0, 50).map(x => x.ticker);
    if (l.length >= 40) std = l;
  } catch (e) {}
  try {
    const l = (await vcTop('upcom', 30)).map(x => x.ticker);
    if (l.length >= 20) up = l;
  } catch (e) {}
  return { PRIME: L.PRIME, STD: std, UPCOM: up };
}

const nowVN = () => new Date(Date.now() + 7 * 3600e3);
const todayVN = () => nowVN().toISOString().slice(0, 10);

async function compute() {
  const ls = await lists();
  const jobs = [];
  for (const G of GROUPS) { jobs.push({ key: '#' + G.g, sym: G.index }); for (const s of ls[G.g]) jobs.push({ key: s, sym: s, G }); }
  const bars = {}; let k = 0;
  await Promise.all(Array.from({ length: 16 }, async () => { while (k < jobs.length) { const j = jobs[k++]; bars[j.key] = await hist(j.sym); } }));
  // ngày phiên đã đóng cửa gần nhất (bỏ nến hôm nay nếu chưa tới 15:00, giống trang)
  const vni = bars['#STD'] || bars['#PRIME'];
  if (!vni) throw new Error('no-index');
  let D = vnDate(vni.t[vni.t.length - 1]);
  const t = nowVN();
  if (D === todayVN() && t.getUTCHours() * 60 + t.getUTCMinutes() < 15 * 60) D = vnDate(vni.t[vni.t.length - 2]);
  const vb = upTo(vni, D); const P = vnDate(vb.t[vb.t.length - 2]);   // phiên trước
  const out = { date: D, prev: P, hot: [], fresh: [], n: 0, miss: [] };
  for (const G of GROUPS) {
    const ib = bars['#' + G.g];
    const mNow = ib ? marketAbove(upTo(ib, D)) : false, mPrev = ib ? marketAbove(upTo(ib, P)) : false;
    for (const s of ls[G.g]) {
      const b = bars[s]; if (!b) { out.miss.push(s); continue; }
      const bNow = upTo(b, D); if (!bNow.t.length || vnDate(bNow.t[bNow.t.length - 1]) !== D) continue;   // hôm nay không giao dịch
      const a = score(bNow, mNow); if (!a) continue; out.n++;
      if (!a.hot) continue;
      const x = { sym: s, g: G.g, name: G.name, score: a.score, why: a.why };
      out.hot.push(x);
      const y = score(upTo(b, P), mPrev);
      if (!y || !y.hot) out.fresh.push(x);
    }
  }
  out.hot.sort((a, b) => b.score - a.score); out.fresh.sort((a, b) => b.score - a.score);
  return out;
}

function message(r) {
  const dd = r.date.slice(8, 10) + '/' + r.date.slice(5, 7);
  const f = r.fresh, one = f.length === 1;
  const title = one ? `🔔 ${f[0].sym} vừa đạt ${f[0].score} điểm` : `🔔 ${f.length} mã mới đạt từ 70 điểm`;
  const lines = f.slice(0, 6).map(x => `${x.sym} ${x.score} điểm · ${x.name}${x.why ? ' · ' + x.why : ''}`);
  if (f.length > 6) lines.push(`+${f.length - 6} mã khác`);
  return { title, body: `Phiên ${dd}: ` + (one ? `${f[0].name}${f[0].why ? ' · ' + f[0].why : ''}` : lines.join('\n')),
    url: one ? '/#' + f[0].sym : '/', sym: one ? f[0].sym : null, tag: 'hot-' + r.date };
}

async function sendAll(msg) {
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://loc-co-phieu.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const subs = (await kv('HGETALL', 'subs')) || [];
  let sent = 0, removed = 0, failed = 0;
  for (let i = 0; i + 1 < subs.length; i += 2) {
    let sub; try { sub = JSON.parse(subs[i + 1]); } catch (e) { continue; }
    try { await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 12 * 3600 }); sent++; }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) { await kv('HDEL', 'subs', subs[i]).catch(() => {}); removed++; }
      else failed++;
    }
  }
  return { subs: subs.length / 2, sent, removed, failed };
}

module.exports = async (req, res) => {
  const q = req.query || {}, dry = q.dry === '1';
  const secret = process.env.CRON_SECRET;
  const authed = !!secret && ((req.headers || {}).authorization === 'Bearer ' + secret);
  if (!dry && !authed) return res.status(401).json({ error: 'unauthorized' });
  try {
    if (dry) {
      if (!memo || Date.now() - memo.t > 600e3) memo = { t: Date.now(), r: await compute() };
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ dry: true, ...memo.r, msg: memo.r.fresh.length ? message(memo.r) : null });
    }
    if (!ready() || !process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return res.status(500).json({ error: 'not-configured' });
    const r = await compute();
    const force = q.force === '1';
    if (r.date !== todayVN() && !force) return res.status(200).json({ skip: 'hôm nay không có phiên', date: r.date });
    if ((await kv('GET', 'alert:last')) === r.date && !force) return res.status(200).json({ skip: 'đã gửi', date: r.date });
    await kv('SET', 'alert:last', r.date);
    await kv('SET', 'alert:result', JSON.stringify({ at: new Date().toISOString(), date: r.date, hot: r.hot.map(x => x.sym + ' ' + x.score), fresh: r.fresh.map(x => x.sym + ' ' + x.score) }));
    const st = r.fresh.length ? await sendAll(message(r)) : { sent: 0 };
    return res.status(200).json({ date: r.date, n: r.n, hot: r.hot.length, fresh: r.fresh.map(x => x.sym + ' ' + x.score), ...st });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
};
module.exports.compute = compute;
