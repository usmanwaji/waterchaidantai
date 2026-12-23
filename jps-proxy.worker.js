/*
  jps-proxy.worker.js — Cloudflare Worker ดึงระดับน้ำ + ฝนสะสม ของกรมชลประทานและการระบายน้ำมาเลเซีย (JPS)
  เฉพาะลุ่มน้ำโก-ลก (Sungai Golok) ฝั่งรัฐกลันตัน จาก Public Infobanjir (publicinfobanjir.water.gov.my)
  ------------------------------------------------------------------
  ทำไมต้องมี: แม่น้ำโก-ลกเป็นแม่น้ำชายแดน ต้นน้ำและลำน้ำสาขาฝั่งซ้ายอยู่ในมาเลเซีย (แอร์ลานัส · บูกิตบุหงา · เจน็อบ)
  thaiwater / กรมชลฯ / ปภ. มีแค่สถานีฝั่งไทย · หน้าเว็บ Infobanjir ไม่เปิด CORS → ให้ Worker ดึงแล้วย่อเหลือเฉพาะลุ่มโก-ลก

  แหล่งข้อมูล (Public Infobanjir · JPS Malaysia · ข้อมูลสาธารณะ ไม่ต้องล็อกอิน):
    index.php/aras-air/data-paras-air/aras-air-data/?state=KEL&district=ALL&station=ALL&lang=en
        ตาราง HTML ระดับน้ำรัฐกลันตัน: ระดับน้ำล่าสุด + เกณฑ์ 4 ระดับ (Normal / Alert / Warning / Danger) · ~30 KB
    wp-content/themes/enlighten/data/latestreadingstrendabc.json
        รายชื่อสถานีทั้งประเทศพร้อมพิกัดและค่าล่าสุด (~1.7 MB · อัปเดตทุก 15 นาที) ใช้เอาพิกัด + ฝน
        ฟิลด์ที่ใช้ (ตรวจเทียบกับตารางบนเว็บ 23 ธ.ค. 69): a รหัส · b ชื่อ · c ละติจูด · d ลองจิจูด · e อำเภอ (District)
        g ลุ่มน้ำย่อย · h ลุ่มน้ำหลัก · i ชนิด (RF / WL / RF,WL) · m ระดับน้ำ · n สถานะ · q เวลาระดับน้ำ · s แนวโน้ม
        w ฝนสะสมตั้งแต่เที่ยงคืน (มม. · ตรงกับคอลัมน์ "Rainfall from Midnight") · y เวลาฝน · -9999 = ไม่มีค่า
        ไม่ JSON.parse ทั้งไฟล์ (กิน CPU) → ค้นข้อความ "h":"Sungai Golok" แล้ว parse เฉพาะสถานีที่เจอ
    wp-content/themes/enlighten/query/getwaterlevellast7dayslead.php?extra=&station=<id>
        ระดับน้ำทุก 5 นาที 7 วัน + เกณฑ์ (ใช้ทำกราฟใน popup) · ~280 KB
  เวลาใน Infobanjir เป็นเวลามาเลเซีย (UTC+8 = เร็วกว่าไทย 1 ชม.) → แปลงเป็น ISO UTC ให้หน้าเว็บแสดงเป็นเวลาไทย

  path:
    /                     สถานะ: Worker รันศูนย์ไหน และเปิด Infobanjir ได้หรือไม่
    /stations.json        สถานีลุ่มโก-ลก (ระดับน้ำ + ฝน) · แคช 10 นาที · Infobanjir ล่มตอบชุดเก่าได้ 6 ชม.
    /graph.json?id=<id>   ระดับน้ำรายชั่วโมง 3 วันของสถานีนั้น (เฉพาะรหัสที่อยู่ใน /stations.json) · แคช 15 นาที
  ไม่ส่งต่อ path อื่น → ไม่เป็น open proxy

  วิธี deploy: dash.cloudflare.com → Workers & Pages → Create → Create Worker (ไม่ใช่ Import a repository)
              → ชื่อ jps-proxy → Deploy → Edit code → วางไฟล์นี้ → Deploy
              ได้ URL https://jps-proxy.<บัญชี>.workers.dev (map.js ตั้งไว้ที่ jps-proxy.newusmanwaji.workers.dev)
  ตรวจ: เปิด https://jps-proxy.<บัญชี>.workers.dev/ ต้องได้ ok: true
        แล้วเปิด /stations.json ต้องได้สถานีประมาณ 15 จุด (ระดับน้ำ 5 · ฝน 10+) เช่น _DPMS0003 Sg. Golok di Rantau Panjang
        ไม่ต้องเปิด Smart Placement (Infobanjir เปิดได้จากต่างประเทศ ทดสอบจากสหรัฐฯ 23 ธ.ค. 69)
  ------------------------------------------------------------------
*/
const ORIGIN = 'https://publicinfobanjir.water.gov.my';
const WL_TABLE = `${ORIGIN}/index.php/aras-air/data-paras-air/aras-air-data/?state=KEL&district=ALL&station=ALL&lang=en`;
const CATALOGUE = `${ORIGIN}/wp-content/themes/enlighten/data/latestreadingstrendabc.json`;
const LAST7 = (id) => `${ORIGIN}/wp-content/themes/enlighten/query/getwaterlevellast7dayslead.php?extra=&station=${encodeURIComponent(id)}`;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const BASIN = 'Sungai Golok';
// สถานีที่ส่งน้ำลงโก-ลกแต่บางแหล่งของ JPS ระบุลุ่มน้ำหลักเป็น Sungai Kelantan (ลุ่มย่อย Sg. Lanas · แอร์ลานัส ติดชายแดนบูเก๊ะตา)
// ตารางระดับน้ำของ Infobanjir เองจัด Sg. Lanas di Air Lanas ไว้ในลุ่ม Sungai Golok
const EXTRA_IDS = ['_DJLI0011', '26281'];   // Sg. Lanas di Air Lanas (ระดับน้ำ+ฝน) · Kg. Air Satan (ฝน · ลุ่มย่อย Sg. Lanas)
// สถานีที่รายชื่อสถานีไม่มีพิกัด: ระดับน้ำเขื่อน Bukit Kwong ใช้พิกัดสถานีฝนของเขื่อนเดียวกัน (25368 Emp. Bukit Kwong)
const FALLBACK_COORDS = { _DPMS0419: [5.926389, 101.958333] };
const TTL_STATIONS = 600;
const STALE_MAX = 6 * 3600;
const TTL_GRAPH = 900;
const TIMEOUT = 25000;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-expose-headers': 'x-cache',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj, null, 2), {
  status, headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what + ' timeout')), ms))]);
const num = (x) => {
  if (x == null || x === '') return null;
  const n = Number(String(x).replace(/,/g, '').trim());
  return isFinite(n) && n > -9000 ? n : null;   // -9999 / -8888 = ไม่มีค่า
};
// "23/12/2026 19:45" (เวลามาเลเซีย UTC+8) → ISO UTC
function myDate(s) {
  const m = String(s || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 8, +m[5])).toISOString();
}
const strip = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/\s+/g, ' ').trim();

async function get(url, what, accept = '*/*') {
  const res = await withTimeout(fetch(url, { headers: { 'User-Agent': UA, Accept: accept, Referer: `${ORIGIN}/aras-air/data-paras-air/?state=KEL&lang=en` } }), TIMEOUT, what);
  if (!res.ok) throw new Error(`${what} HTTP ${res.status}`);
  const text = await res.text();
  // ช่วงปิดปรับปรุง Infobanjir ตอบ 200 เป็นหน้า "Notis Gangguan" แทน error
  if (/Notis Gangguan/i.test(text.slice(0, 5000))) throw new Error(`${what}: maintenance page`);
  return text;
}

/* ---------- ตาราง HTML ระดับน้ำ ---------- */
// คอลัมน์: No · Station ID · Station Name · District · Main Basin · Sub River Basin · Last Updated · Water Level (ลิงก์กราฟ stationid=) · Normal · Alert · Warning · Danger
function parseWlTable(html) {
  const out = [];
  for (const row of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (cells.length < 12) continue;
    const id = (cells[7].match(/stationid=([^"'&\s>]+)/i) || [])[1];
    if (!id) continue;
    const c = cells.map(strip);
    out.push({
      id: decodeURIComponent(id), code: c[1] || null, name: c[2], district: c[3], basin: c[4], subBasin: c[5],
      at: myDate(c[6]), level: num(c[7]), normal: num(c[8]), alert: num(c[9]), warning: num(c[10]), danger: num(c[11]),
    });
  }
  return out;
}

/* ---------- รายชื่อสถานีทั้งประเทศ (ค้นข้อความ ไม่ parse ทั้งไฟล์) ---------- */
function objectAt(text, from) {
  const start = text.lastIndexOf('{"a":', from);
  const end = text.indexOf('}', from);
  if (start < 0 || end < 0) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}
function pickCatalogue(text) {
  if (!/^\s*\[/.test(text)) throw new Error('catalogue is not a JSON array');
  const found = new Map();
  const add = (o) => { if (o && o.a && !found.has(o.a)) found.set(o.a, o); };
  for (const needle of [`"h":"${BASIN}"`, `"h": "${BASIN}"`]) {
    let i = text.indexOf(needle);
    while (i >= 0) { add(objectAt(text, i)); i = text.indexOf(needle, i + needle.length); }
  }
  for (const id of EXTRA_IDS) {
    const i = text.indexOf(`{"a":"${id}"`);
    if (i >= 0) add(objectAt(text, i + 5));
  }
  return [...found.values()];
}

async function buildStations() {
  const [tableR, catR] = await Promise.allSettled([get(WL_TABLE, 'water level table', 'text/html'), get(CATALOGUE, 'catalogue', 'application/json')]);
  if (catR.status !== 'fulfilled') throw catR.reason;
  const cat = pickCatalogue(catR.value);
  if (!cat.length) throw new Error('no Sungai Golok stations in catalogue');
  const byId = new Map(cat.map((o) => [o.a, o]));
  const table = tableR.status === 'fulfilled' ? parseWlTable(tableR.value) : [];
  const keepWl = (r) => r.basin === BASIN || EXTRA_IDS.includes(r.id) || byId.has(r.id) && byId.get(r.id).h === BASIN;
  const stations = [];
  const seenWl = new Set();
  // 1) สถานีระดับน้ำ: ค่าจากตาราง (มีเกณฑ์ครบ 4 ระดับ) + พิกัด/ฝนจากรายชื่อสถานี
  for (const r of table.filter(keepWl)) {
    const o = byId.get(r.id) || {};
    const fb = FALLBACK_COORDS[r.id] || [];
    const lat = num(o.c) ?? fb[0] ?? null, lon = num(o.d) ?? fb[1] ?? null;
    if (lat == null || lon == null) continue;   // ไม่มีพิกัด วางบนแผนที่ไม่ได้
    seenWl.add(r.id);
    stations.push({
      id: r.id, code: r.code, name: r.name, district: r.district, basin: r.basin, subBasin: r.subBasin, lat, lon,
      type: String(o.i || 'WL'), level: r.level, at: r.at, trend: o.s || null,
      normal: r.normal, alert: r.alert, warning: r.warning, danger: r.danger, status: o.n || null,
      rainToday: /RF/.test(o.i || '') ? num(o.w) : null, rainAt: /RF/.test(o.i || '') ? myDate(o.y) : null,
    });
  }
  // 2) ที่เหลือในรายชื่อสถานี: สถานีวัดฝนอย่างเดียว · หรือสถานีระดับน้ำที่ตารางโหลดไม่สำเร็จ (ใช้ค่าจากรายชื่อสถานี ไม่มีเกณฑ์ครบ)
  for (const o of cat) {
    if (seenWl.has(o.a)) continue;
    const lat = num(o.c), lon = num(o.d), type = String(o.i || '');
    if (lat == null || lon == null || !type) continue;
    const hasWl = /WL/.test(type) && num(o.m) != null;
    if (!hasWl && !/RF/.test(type)) continue;
    stations.push({
      id: o.a, code: null, name: String(o.b || o.a).trim(), district: o.e || '', basin: o.h || '', subBasin: o.g || '', lat, lon,
      type: hasWl ? type : 'RF', level: hasWl ? num(o.m) : null, at: hasWl ? myDate(o.q) : null, trend: hasWl ? o.s || null : null,
      normal: null, alert: null, warning: null, danger: null, status: hasWl ? o.n || null : null,
      rainToday: /RF/.test(type) ? num(o.w) : null, rainAt: /RF/.test(type) ? myDate(o.y) : null,
    });
  }
  // สถานีฝนอย่างเดียวที่อยู่จุดเดียวกับสถานีที่มีค่าฝนแล้ว (ห่างไม่ถึง 300 ม. เช่น เขื่อน Bukit Kwong มีทั้ง F1 และ RHN) → ไม่ซ้ำหมุด
  // สถานีระดับน้ำที่ไม่มีค่าฝนของตัวเอง → ใช้ค่าฝนของสถานีวัดฝนที่จุดเดียวกัน แล้วไม่วางหมุดฝนซ้ำ
  const near = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 110.6) < 0.3;
  for (const w of stations.filter((x) => x.level != null && x.rainToday == null)) {
    const r = stations.find((x) => x.level == null && x.rainToday != null && near(w, x));
    if (r) { w.rainToday = r.rainToday; w.rainAt = r.rainAt; w.rainFrom = r.name; }
  }
  for (let i = stations.length - 1; i >= 0; i--) {
    const s = stations[i];
    if (s.level == null && stations.some((x, j) => j !== i && x.rainToday != null && near(s, x) && (x.level != null || j < i))) stations.splice(i, 1);
  }
  stations.sort((a, b) => (b.level != null) - (a.level != null) || b.lat - a.lat);
  const dts = stations.map((s) => s.at || s.rainAt).filter(Boolean).sort();
  return {
    updated: dts[dts.length - 1] || null, fetchedAt: new Date().toISOString(),
    source: 'Public Infobanjir · Jabatan Pengairan dan Saliran Malaysia (JPS)', basin: BASIN,
    tableOk: tableR.status === 'fulfilled', total: stations.length, stations,
  };
}

async function cached(ctx, keyUrl, ttl, build) {
  const cache = caches.default, key = new Request(keyUrl);
  const hit = await cache.match(key);
  const age = hit ? (Date.now() - Number(hit.headers.get('x-stored') || 0)) / 1000 : Infinity;
  const send = (text, from) => new Response(text, { headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120', 'x-cache': from } });
  if (hit && age < ttl) return send(await hit.text(), 'HIT');
  try {
    const text = JSON.stringify(await build());
    ctx.waitUntil(cache.put(key, new Response(text, { headers: { 'x-stored': String(Date.now()), 'cache-control': `public, max-age=${STALE_MAX}` } })));
    return send(text, 'MISS');
  } catch (e) {
    if (hit && age < STALE_MAX) return send(await hit.text(), 'STALE');
    return json({ error: String(e.message || e) }, 502);
  }
}

/* ---------- กราฟระดับน้ำ: ค่าทุก 5 นาที 7 วัน → รายชั่วโมง 72 ชม. ---------- */
async function buildGraph(id) {
  const text = await get(LAST7(id), 'graph', 'application/json');
  if (/No result/i.test(text.slice(-200))) throw new Error('no graph data');
  const j = JSON.parse(text);
  const info = j.info || {};
  const pts = (j.values || []).map((v) => ({ t: myDate(v.dt), v: num(v.clean ?? v.final ?? v.raw) })).filter((p) => p.t && p.v != null);
  if (!pts.length) throw new Error('no graph data');
  const last = Date.parse(pts[pts.length - 1].t);
  const hourly = new Map();
  for (const p of pts) {
    const ms = Date.parse(p.t);
    if (last - ms > 72 * 3600e3) continue;
    hourly.set(Math.floor(ms / 3600e3), p);   // ค่าสุดท้ายของแต่ละชั่วโมง
  }
  const h = [...hourly.values()];
  return { id, name: info.name || id, normal: num(info.normal), alert: num(info.alert), warning: num(info.warning), danger: num(info.danger),
    t: h.map((p) => p.t), v: h.map((p) => p.v) };
}

async function graphJson(ctx, url) {
  const id = url.searchParams.get('id') || '';
  if (!/^[A-Za-z0-9_]{2,40}$/.test(id)) return json({ error: 'bad id' }, 400);
  // ยอมเฉพาะรหัสที่อยู่ในชุดสถานีลุ่มโก-ลก (กันคนใช้ Worker ดึงสถานีอื่นทั้งประเทศ)
  const list = await (await cached(ctx, 'https://jps-proxy.cache/stations.json', TTL_STATIONS, buildStations)).json().catch(() => null);
  if (!list || !Array.isArray(list.stations) || !list.stations.some((s) => s.id === id && s.level != null)) return json({ error: 'unknown station' }, 404);
  return cached(ctx, `https://jps-proxy.cache/graph/${id}`, TTL_GRAPH, () => buildGraph(id));
}

async function status(request) {
  let runsIn = null;
  try { runsIn = ((await (await withTimeout(fetch('https://www.cloudflare.com/cdn-cgi/trace'), 8000, 'trace')).text()).match(/^colo=(\w+)/m) || [])[1] || null; } catch {}
  const probe = async (u) => {
    const t0 = Date.now();
    try {
      const r = await withTimeout(fetch(u, { headers: { 'User-Agent': UA }, redirect: 'manual' }), 15000, 'probe');
      if (r.body) r.body.cancel();
      return { url: u, status: r.status, ms: Date.now() - t0 };
    } catch (e) { return { url: u, error: String(e.message || e), ms: Date.now() - t0 }; }
  };
  const probes = await Promise.all([probe(WL_TABLE), probe(CATALOGUE)]);
  return json({ ok: probes.every((p) => p.status === 200), requestEnteredAt: (request.cf && request.cf.colo) || '', runsIn, probes,
    use: ['/stations.json', '/graph.json?id=_DPMS0003'] });
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405, headers: CORS });
    const url = new URL(request.url);
    try {
      if (url.pathname === '/') return status(request);
      if (url.pathname === '/stations.json') return cached(ctx, 'https://jps-proxy.cache/stations.json', TTL_STATIONS, buildStations);
      if (url.pathname === '/graph.json') return graphJson(ctx, url);
      return json({ error: 'not found', use: ['/stations.json', '/graph.json?id=<id>'] }, 404);
    } catch (e) {
      return json({ error: String(e.message || e) }, 502);
    }
  },
};
