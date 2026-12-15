/*
  mekhfon-proxy — Cloudflare Worker
  ------------------------------------------------------------------
  ภาพเมฆฝนเรดาร์รวมทั้งประเทศ (composite) ของ app.mekhfon.com/tmd
  สำหรับการ์ด "คาดการณ์ฝน" ของ naraflood.com

  API ของ mekhfon (/api/radar/timeline, /api/composite/live) ไม่เปิด CORS
  worker นี้อ่านทั้งสองตัว แล้วตอบรายการเฟรมแบบย่อพร้อม CORS
    - ภาพที่ผ่านมาไม่เกิน PAST_MIN นาทีก่อนภาพล่าสุด ("ตอนนี้")
    - ภาพคาดการณ์ต่อจากนั้นไม่เกิน ?ahead= นาที (ค่าเริ่มต้น AHEAD_MIN)
  ตัวภาพ (.webp โปร่งใส ทั้งประเทศ 2554×4101) ดึงตรงจาก app.mekhfon.com ได้
  เพราะ <img> ไม่ต้องใช้ CORS · URL มี ?v= เป็น hash จึงแคชได้ถาวร

  GET /frames  →  { generated_at, now, step_min, bounds, frames:[{t, url, fc}] }

  deploy: Workers & Pages → Create Worker → ชื่อ mekhfon-proxy → วางไฟล์นี้ → Save and deploy
  (ไม่มี binding / secret) · ทดสอบ https://mekhfon-proxy.<บัญชี>.workers.dev/frames
*/
const UP = 'https://app.mekhfon.com';
const PAST_MIN = 30;
const AHEAD_MIN = 120;
const CACHE_SECONDS = 60;

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors() });
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/+|\/+$/g, '');
    if (!path) return new Response('mekhfon proxy OK — ใช้ /frames', { headers: cors() });
    if (path !== 'frames') return new Response('Not found', { status: 404, headers: cors() });

    const ahead = Math.max(0, Math.min(180, parseInt(url.searchParams.get('ahead') || AHEAD_MIN, 10) || 0));
    const cache = caches.default;
    const key = new Request(url.origin + '/frames?ahead=' + ahead);
    const hit = await cache.match(key);
    if (hit) return hit;

    let tl, live;
    try {
      [tl, live] = await Promise.all([get('/api/radar/timeline'), get('/api/composite/live?include_video=0')]);
    } catch (e) {
      return json({ error: 'upstream: ' + (e.message || e) }, 502);
    }
    const res = json(build(tl, live, ahead), 200);
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
};

async function get(p) {
  const r = await fetch(UP + p, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(p + ' ' + r.status);
  return r.json();
}

const ms = s => Date.parse(s);
const iso = t => new Date(t).toISOString().replace('.000Z', 'Z');

function build(tl, live, ahead) {
  const obs = (tl?.frames || []).filter(f => f.url && f.valid_time && f.bounds);
  if (!obs.length) return { generated_at: null, frames: [] };
  const last = obs[obs.length - 1];
  const now = ms(last.valid_time);
  const bounds = last.bounds;
  const frames = obs
    .filter(f => ms(f.valid_time) >= now - PAST_MIN * 60000)
    .map(f => ({ t: iso(ms(f.valid_time)), url: UP + f.url, fc: false, b: f.bounds }));

  /* ภาพคาดการณ์: forecast/frame_+NN.webp · เวลาอยู่ใน forecast_analysis[name].valid_time
     ถ้าชุดคาดการณ์เก่ากว่าภาพล่าสุด ตัดเฟรมที่เวลาไม่เกิน "ตอนนี้" ทิ้ง */
  if (live?.forecast_available && live.forecast_analysis && live.image_versions) {
    const fb = live.bounds || bounds;
    Object.keys(live.forecast_analysis)
      .filter(n => /^forecast\/frame_\+\d+\.webp$/.test(n) && live.image_versions[n])
      .map(n => ({ n, t: ms(live.forecast_analysis[n].valid_time) }))
      .filter(x => x.t > now && x.t <= now + ahead * 60000)
      .sort((a, b) => a.t - b.t)
      .forEach(x => frames.push({
        t: iso(x.t),
        url: `${UP}/static/composite/${x.n}?v=${live.image_versions[x.n]}`,
        fc: true,
        b: fb
      }));
  }
  /* bounds ทุกเฟรมเท่ากันตามปกติ · ส่งแยกเฉพาะเฟรมที่ต่างจากตัวหลัก */
  const same = b => JSON.stringify(b) === JSON.stringify(bounds);
  frames.forEach(f => { if (same(f.b)) delete f.b; });
  return {
    generated_at: tl.run_id || iso(now),
    now: iso(now),
    step_min: tl.cadence_minutes || 5,
    forecast_at: live?.forecast_timestamp || null,
    bounds,
    frames
  };
}

function json(o, status) {
  return new Response(JSON.stringify(o), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${CACHE_SECONDS}`,
      ...cors()
    }
  });
}
function cors() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, Content-Type'
  };
}
