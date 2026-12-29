// Chấm điểm kỹ thuật 100 điểm – GIỐNG HỆT hàm analyze() trong index.html (sửa bên đó thì sửa cả ở đây).
// Xu hướng 35 · Breakout 25 · RSI 15 · MACD 15 · Thị trường 10. "Đạt" = không thanh khoản thấp và ≥ 70 điểm.
const vnDate = t => new Date(t * 1000 + 7 * 3600e3).toISOString().slice(0, 10);

function smaArr(a, n) { const out = new Array(a.length).fill(null); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) out[i] = s / n; } return out; }
function rsiArr(c, n = 14) {
  const out = new Array(c.length).fill(null); let g = 0, l = 0;
  const val = () => g + l === 0 ? 50 : l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0);
    if (i <= n) { g += up; l += dn; if (i === n) { g /= n; l /= n; out[i] = val(); } }
    else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; out[i] = val(); }
  }
  return out;
}
function emaArr(a, n) {
  const out = new Array(a.length).fill(null), k = 2 / (n + 1); let e = null, s = 0, c = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]; if (x == null) continue;
    if (e === null) { s += x; c++; if (c === n) { e = s / n; out[i] = e; } } else { e = x * k + e * (1 - k); out[i] = e; }
  }
  return out;
}
function macdOf(c) {
  const e12 = emaArr(c, 12), e26 = emaArr(c, 26);
  const m = c.map((_, i) => e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
  const s = emaArr(m, 9); const h = m.map((x, i) => x != null && s[i] != null ? x - s[i] : null); return { m, s, h };
}
// giữ các nến có ngày ≤ d (chuỗi 'YYYY-MM-DD')
function upTo(b, d) { let n = b.t.length; while (n > 0 && vnDate(b.t[n - 1]) > d) n--; const o = {}; for (const k in b) o[k] = b[k].slice(0, n); return o; }
// chỉ số sàn trên MA50?
function marketAbove(b) { const i = b.c.length - 1; if (i < 50) return false; return b.c[i] > smaArr(b.c, 50)[i]; }

function score(b, mktAbove) {
  const n = b.c.length, i = n - 1, c = b.c[i];
  if (n < 60) return null;
  const ma20 = smaArr(b.c, 20), ma50 = smaArr(b.c, 50), rsi = rsiArr(b.c);
  const vol20 = b.v.slice(i - 20, i).reduce((a, x) => a + x, 0) / 20;
  const volRatio = vol20 ? b.v[i] / vol20 : 0;
  const hh20 = Math.max(...b.h.slice(i - 20, i));
  let v20 = 0; for (let k = i - 19; k <= i; k++) v20 += b.c[k] * b.v[k];
  const val20 = v20 / 20 / 1e6;
  const illiquid = val20 < 1;
  const r = rsi[i], rPrev = rsi[i - 1], minR3 = Math.min(rsi[i - 2], rsi[i - 1], rsi[i]);
  const ma20up = ma20[i] > ma20[i - 5];
  let p = 0;
  p += c > ma20[i] ? 10 : 0;
  p += c > ma50[i] ? 10 : 0;
  p += ma20[i] > ma50[i] ? 10 : 0;
  p += ma20up ? 5 : 0;
  const dist = c / hh20 - 1;
  p += c > hh20 ? 15 : (dist > -0.03 ? 6 : 0);
  p += volRatio >= 1.5 ? 10 : volRatio >= 1.2 ? 5 : 0;
  const bottom = minR3 < 30 && r > rPrev;
  p += bottom ? 12 : r > 80 ? 0 : r >= 70 ? 8 : r >= 50 ? 15 : r >= 40 ? 6 : r >= 30 ? 3 : 0;
  const md = macdOf(b.c), M = md.m[i], S = md.s[i], Hs = md.h[i];
  let crossAgo = -1; for (let k = 0; k < 3; k++) { const a = md.h[i - k], q = md.h[i - k - 1]; if (a != null && q != null && a > 0 && q <= 0) { crossAgo = k; break; } }
  const histUp = Hs != null && md.h[i - 1] != null && Hs > md.h[i - 1];
  p += M > S ? 5 : 0;
  p += M > 0 ? 5 : 0;
  p += crossAgo >= 0 || histUp ? 5 : 0;
  p += mktAbove ? 10 : 0;
  const trend = c > ma20[i] && c > ma50[i] && ma20[i] > ma50[i] && ma20up;
  const breakout = c > hh20 && volRatio >= 1.5;
  return { score: p, illiquid, hot: !illiquid && p >= 70, why: breakout ? 'Breakout' : trend ? 'Xu hướng' : '' };
}

module.exports = { vnDate, upTo, marketAbove, score };
