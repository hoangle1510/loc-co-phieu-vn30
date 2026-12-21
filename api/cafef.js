// Lấy các báo cáo "Cập nhật doanh nghiệp – Khuyến nghị" mới nhất trên CafeF (khoảng 13 báo cáo),
// mở từng báo cáo để đọc: mã CK, CTCK, ngày, khuyến nghị, giá mục tiêu.
// Gọi: /api/cafef
const { isLoggedIn } = require('./_auth');
const BASE = 'https://cafef.vn';
const LIST = BASE + '/du-lieu/phan-tich-bao-cao/cap-nhat-doanh-nghiep-khuyen-nghi.chn';
const TTL = 3600 * 1000;               // nhớ tạm 1 giờ
let memo = null;                       // {t, data}

async function getText(url) {
  const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: ctl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(tm); }
}
const unhtml = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&#x2B;/g, '+').replace(/&amp;/g, '&')
  .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#xA;/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function field(html, label) {
  const i = html.indexOf(label);
  if (i < 0) return '';
  const m = html.slice(i, i + 1500).match(/item-right[^>]*>([\s\S]*?)<\/div>/);
  return m ? m[1] : '';
}

const RECS = 'mua tích lũy|mua mạnh|mua|khả quan|kém khả quan|nắm giữ|trung lập|bán|tăng tỷ trọng|giảm tỷ trọng|theo dõi|tích cực|outperform|underperform|neutral|hold|buy|sell';
function parseRec(title, text) {
  let m = title.match(/^\[\s*[A-Z0-9]{3}\s*\/\s*([^\/\]]+?)\s*[\/\]]/);           // [HPG/MUA/ ...]
  if (m && /[A-Za-zÀ-ỹ]/.test(m[1]) && !/giá/i.test(m[1])) return m[1].trim().toUpperCase();
  m = text.match(new RegExp('(?:khuyến nghị|đánh giá|xếp hạng)\\s+(?:là\\s+|ở mức\\s+)?(' + RECS + ')(?=$|[\\s,.;:)])', 'i'));
  if (m) return m[1].toUpperCase();
  m = title.match(/(?:^|[\s\[\/:(,–-])(MUA TÍCH LŨY|MUA|KHẢ QUAN|NẮM GIỮ|TRUNG LẬP|BÁN)(?=$|[\s\]\/:),.–-])/);
  return m ? m[1] : '';
}
function parseTP(text) {
  const m = text.match(/(?:giá mục tiêu|giá MT|giá trị hợp lý|target price)\D{0,20}?(\d{1,3}(?:[.,]\d{3})+|\d{4,6})(?!\d)/i);
  if (!m) return null;
  const v = Number(m[1].replace(/[.,]/g, ''));
  return v >= 1000 && v < 2000000 ? v : null;
}

async function readReport(path) {
  const url = BASE + path;
  const h = await getText(url);
  const tm = h.match(/item-first-content-title" title="([^"]+)"/);
  const title = unhtml(tm ? tm[1] : '');
  const syms = [...field(h, 'Mã CK:</div>').matchAll(/>([A-Z0-9]{3})<\/a>/g)].map(x => x[1]);
  const srcFull = unhtml(field(h, 'Nguồn báo cáo:</div>'));
  const src = (srcFull.split(' - ').pop() || srcFull).trim();
  const date = unhtml(field(h, 'Ngày phát hành:</div>'));
  let summary = '';
  const di = h.indexOf('Ngày phát hành:</div>');
  if (di >= 0) { const sm = h.slice(di).match(/color: #353535;[^"]*">([\s\S]*?)<\/div>/); if (sm) summary = unhtml(sm[1]); }
  const text = title + ' . ' + summary;
  return { syms, src, srcFull, d: date, title, summary, rec: parseRec(title, text), tp: parseTP(text), link: url };
}

async function getAll() {
  if (memo && Date.now() - memo.t < TTL) return memo.data;
  const list = await getText(LIST);
  const paths = [...new Set([...list.matchAll(/href="(\/du-lieu\/report\/[^"?]+\.chn)/g)].map(m => m[1]))].slice(0, 20);
  const out = []; let i = 0;
  async function worker() { while (i < paths.length) { const p = paths[i++]; try { out.push(await readReport(p)); } catch (e) { } } }
  await Promise.all(Array.from({ length: 6 }, worker));
  // chỉ giữ báo cáo về đúng 1 mã, có ngày hợp lệ
  const seen = new Set();
  const data = out.filter(x => x.syms.length === 1 && /^\d{2}\/\d{2}\/\d{4}$/.test(x.d))
    .filter(x => { const k = x.syms[0] + '|' + x.src + '|' + x.d + '|' + x.title; if (seen.has(k)) return false; seen.add(k); return true; })
    .map(x => ({ sym: x.syms[0], d: x.d, src: x.src, srcFull: x.srcFull, rec: x.rec, tp: x.tp, title: x.title, summary: x.summary, link: x.link }));
  memo = { t: Date.now(), data };
  return data;
}

module.exports = async (req, res) => {
  if (!isLoggedIn(req)) return res.status(401).json({ error: 'unauthorized' });
  try {
    const data = await getAll();
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return res.status(200).json(data);
  } catch (e) {
    return res.status(502).json({ error: 'upstream' });
  }
};
module.exports.getAll = getAll;   // để chạy thử trên máy
