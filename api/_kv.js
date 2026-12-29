// Kho lưu nhỏ (Upstash Redis qua REST) – tạo trên Vercel: Storage → Upstash for Redis → Connect to project.
// Vercel tự thêm biến KV_REST_API_URL + KV_REST_API_TOKEN (hoặc UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
const env = () => ({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
});
const ready = () => { const e = env(); return !!(e.url && e.token); };

async function kv(...cmd) {
  const e = env();
  if (!e.url || !e.token) throw new Error('kv-missing');
  const r = await fetch(e.url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + e.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error('kv: ' + j.error);
  return j.result;
}

module.exports = { kv, ready };
