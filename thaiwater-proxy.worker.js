/*
  thaiwater-proxy.worker.js — Cloudflare Worker ดึงข้อมูล สสน. (thaiwater) ครั้งเดียวแล้วแจกผู้ชมทุกคน
  ------------------------------------------------------------------
  *** ปิดอยู่เป็นค่าเริ่มต้น *** ต้องได้รับอนุญาตจาก สสน. ก่อนจึงเปิดใช้
  thaiwater จำกัดคำขอจากเว็บเรา (429 client_ratelimit) Worker นี้มีไว้ลดจำนวนคำขอ "ตามที่ตกลงกับ สสน."
  ไม่ใช่ไว้หลบข้อจำกัด · ยังไม่ตั้ง HII_APPROVED จะไม่ส่งคำขอไป สสน. เลย (ตอบ 503)

  path (เฉพาะนราธิวาส · ไม่ส่งต่อ path อื่น จึงไม่เป็น open proxy):
    /                  สถานะ
    /waterlevel.json   = public/waterlevel?province_code=96
    /rain24.json       = public/rain_24h?province_code=96

  ตั้งค่า (Settings → Variables and Secrets) หลังได้รับอนุญาต:
    HII_APPROVED     = yes
    HII_NOTE         = บันทึกการอนุญาต เช่น "โทรศัพท์ ธ.ค. 69 ทุก 15 นาที ไม่ใช้ key" (หน้าสถานะบอกแค่ว่ามีหรือไม่มี)
    EVERY_MIN        = ความถี่ (นาที) ค่าเริ่มต้นและต่ำสุด 15 ตามที่ตกลงกับ สสน. · ตั้งถี่กว่านี้ไม่ได้
    HII_KEY          = (Secret) key ที่ สสน. ให้ ถ้ามี
    HII_KEY_HEADER   = ชื่อ header ของ key ตามที่ สสน. แจ้ง ค่าเริ่มต้น x-api-key
  *** ต้องตั้ง *** Settings → Runtime → Placement → Region: AWS ap-southeast-7 ให้ทุกคนใช้แคชชุดเดียวกัน
  ไม่ตั้ง แต่ละศูนย์ของ Cloudflare จะดึงแยกกัน รวมแล้วถี่กว่า 15 นาที
  หน้าเว็บเรียกที่ PROXY ใน js/thaiwater.js
  ------------------------------------------------------------------
*/
const BASE = 'https://api-v3.thaiwater.net/api/v1/thaiwater30';
const ROUTES = {
  '/waterlevel.json': `${BASE}/public/waterlevel?province_code=96`,
  '/rain24.json': `${BASE}/public/rain_24h?province_code=96`,
};
const STALE_MAX = 6 * 3600e3;                       // ต้นทางล่ม: ตอบชุดเก่าได้ไม่เกินนี้ (แต่ละสถานีมีเวลาวัดของตัวเอง)
const LIMIT_STEPS = [5, 10, 20, 40, 60];            // เจอ 429 พักกี่นาที
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-expose-headers': 'x-cache, x-fetched-at' };
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const inflight = new Map();
let memLimit = { n: 0, until: 0 };

const keyOf = (name) => new Request(`https://thaiwater-proxy.internal/${name}`);
async function getState(cache) {
  const r = await cache.match(keyOf('limit'));
  const c = r ? await r.json() : null;
  return c && c.until > memLimit.until ? c : memLimit;
}
async function setState(cache, v) {
  memLimit = v;
  await cache.put(keyOf('limit'), new Response(JSON.stringify(v), { headers: { 'cache-control': 'max-age=7200' } }));
}

async function refresh(path, env, cache) {
  const headers = { accept: 'application/json', 'user-agent': 'naraflood.com (DDPM Narathiwat; naraflood@gmail.com)' };
  if (env.HII_KEY) headers[env.HII_KEY_HEADER || 'x-api-key'] = env.HII_KEY;
  const res = await fetch(ROUTES[path], { headers, signal: AbortSignal.timeout(25000) });
  if (res.status === 429) {
    const n = Math.min((await getState(cache)).n + 1, LIMIT_STEPS.length);
    await setState(cache, { n, until: Date.now() + LIMIT_STEPS[n - 1] * 60e3 });
    throw new Error('HTTP 429');
  }
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const body = await res.text();
  const j = JSON.parse(body);
  if (!Array.isArray(j.data)) throw new Error('no data');
  if (memLimit.n) await setState(cache, { n: 0, until: 0 });
  const at = Date.now();
  await cache.put(keyOf(path), new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${STALE_MAX / 1000}`, 'x-at': String(at) } }));
  return { body, at };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (req.method !== 'GET') return json({ error: 'GET only' }, 405);
    const path = new URL(req.url).pathname;
    const on = env.HII_APPROVED === 'yes';
    const every = Math.max(15, Number(env.EVERY_MIN) || 15);
    const cache = caches.default;
    if (path === '/') {
      const L = await getState(cache);
      return json({ enabled: on, hasNote: !!env.HII_NOTE, hasKey: !!env.HII_KEY, everyMin: every, limitedUntil: L.until > Date.now() ? new Date(L.until).toISOString() : null, use: Object.keys(ROUTES) });
    }
    if (!ROUTES[path]) return json({ error: 'not found' }, 404);
    if (!on) return json({ error: 'disabled: waiting for HII approval (set HII_APPROVED=yes)' }, 503);

    const hit = await cache.match(keyOf(path));
    const at = hit ? Number(hit.headers.get('x-at')) : 0;
    const out = (body, t, tag) => new Response(body, { headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60', 'x-cache': tag, 'x-fetched-at': new Date(t).toISOString() } });
    if (hit && Date.now() - at < every * 60e3) return out(hit.body, at, 'HIT');
    try {
      if ((await getState(cache)).until > Date.now()) throw new Error('HTTP 429');
      if (!inflight.has(path)) inflight.set(path, refresh(path, env, cache).finally(() => inflight.delete(path)));
      const f = await inflight.get(path);
      return out(f.body, f.at, 'MISS');
    } catch (e) {
      if (hit && Date.now() - at < STALE_MAX) return out(hit.body, at, 'STALE');
      return json({ error: String(e.message || e) }, /429/.test(e.message) ? 429 : 502);
    }
  },
};
