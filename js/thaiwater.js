/* js/thaiwater.js · ตัวกลางเรียก API thaiwater (สสน.) และโทรมาตร ทน. ของทุกหน้า
 * thaiwater จำกัดจำนวนคำขอ (HTTP 429 client_ratelimit) ไฟล์นี้ทำให้เว็บเราขอน้อยลงและหยุดเมื่อถูกบอกให้หยุด:
 *   · เก็บคำตอบไว้ในเครื่องผู้ใช้ (Cache API) ใช้ร่วมกันทุกหน้า/ทุกแท็บ ขอใหม่เมื่อครบอายุของข้อมูลชนิดนั้น
 *   · คำขอซ้ำที่กำลังรออยู่ใช้ผลเดียวกัน
 *   · เจอ 429 → พักทุกคำขอไป thaiwater 5 → 10 → 20 → 40 → 60 นาที (กดรีเฟรชก็ไม่ขอเพิ่ม)
 *   · ระหว่างพัก/ล่ม ตอบชุดล่าสุดที่ยังไม่เกิน max · แต่ละสถานีมีเวลาวัดของตัวเอง หน้าเว็บตัดค่าเก่าเกิน 6 ชม. ออกเอง
 *
 * PROXY: Worker thaiwater-proxy ดึงระดับน้ำ/ฝนนราธิวาสทุก 15 นาทีตามที่ตกลงกับ สสน. แล้วแจกทุกคน
 *        Worker ยังไม่ deploy / ยังไม่เปิด (404, 503, ติดต่อไม่ได้) → ขอตรงแบบเดิม · Worker ตอบ 429 → พัก ไม่ขอตรงซ้ำ
 *
 * สำรอง: ระดับน้ำนราธิวาสดึงจาก สสน. ไม่ได้ (429 / ล่ม / ว่าง) → ใช้ชุดเดียวกันที่ Longdo Water เผยแพร่ให้นักพัฒนา (water.longdo.com/about#dev)
 *        ต้นทางเป็นคลังข้อมูลน้ำแห่งชาติ (สสน.) เหมือนกัน · แปลงกลับเป็นรูปแบบ thaiwater ทุกหน้าจึงใช้ได้โดยไม่ต้องแก้
 *        ไม่ใช่การขอ สสน. ซ้ำระหว่างถูกพัก
 */
(function(){
'use strict';
const PROXY = 'https://thaiwater-proxy.newusmanwaji.workers.dev';
const MIN = 60e3, H = 60*MIN;
/* ttl = ภายในนี้ไม่ขอใหม่ · max = เก่ากว่านี้ไม่ใช้แม้ขอใหม่ไม่ได้ */
const RULES = [
  [/\/public\/waterlevel\?/,       {ttl: 8*MIN,  max: 6*H,  proxy:'/waterlevel.json'}],
  [/\/public\/rain_24h/,           {ttl: 15*MIN, max: 1*H,  proxy:'/rain24.json'}],
  [/\/public\/waterlevel_graph/,   {ttl: 30*MIN, max: 2*H}],
  [/\/provinces\/rain3d/,          {ttl: 3*H,    max: 24*H}],
  [/\/public\/rain7day_forecast/,  {ttl: 3*H,    max: 12*H}],
  [/\/analyst\/dam/,               {ttl: 3*H,    max: 24*H}],
  [/\/analyst\/cctv/,              {ttl: 24*H,   max: 7*24*H}],
];
/* โทรมาตร ทน. (js/dwr.js): สถานีวัดทุกนาที แต่คำตอบใหญ่ ~70 KB จึงขอใหม่ทุก 10 นาที · สถานีที่ไม่มีค่าวัดน้ำขอใหม่ทุก 6 ชม.
   slim = เก็บเฉพาะส่วนที่ใช้ · ตัดลิงก์กล้องของ ทน. ซึ่งมีรหัสเข้ากล้องติดมา ไม่ให้เก็บไว้ในเครื่องผู้ใช้ */
const slimDwr = j => { const v = j?.value; if(!v?.fullCon) return j; const f = v.fullCon, e = {...f.entity};
  Object.keys(e).forEach(k => { if(/link/i.test(k)) delete e[k]; });
  return {value:{fullCon:{entity:e, provinceLabel:f.provinceLabel, districtLabel:f.districtLabel, subBasin:f.subBasin}, stationCurrentData:v.stationCurrentData, wlChart:{past:(v.wlChart?.past||[]).slice(-73)}}}; };
RULES.push([/telemetry\.dwr\.go\.th/, {ttl: 10*MIN, idle: 6*H, isIdle: d => d?.value?.stationCurrentData?.wl==null, max: 6*H, slim: slimDwr}]);
const DEF = {ttl: 5*MIN, max: 1*H};
const STORE = 'thaiwater-data', KEYS = 'nf_tw_limit';
const keyOf = url => /dwr\.go\.th/.test(url) ? KEYS + '_dwr' : KEYS;   // แต่ละหน่วยงานพักแยกกัน
const STEPS = [5, 10, 20, 40, 60];
const mem = new Map(), inflight = new Map();

const is = url => /^https:\/\/(api-v3\.thaiwater\.net\/api|telemetry\.dwr\.go\.th\/api\/public\/station)\//.test(url);
const rule = url => (RULES.find(([re]) => re.test(url)) || [0, DEF])[1];
const lm = {};
function limit(url){ const K = keyOf(url); try{ return JSON.parse(localStorage.getItem(K) || 'null') || {n:0, until:0}; }catch(e){ return lm[K] || {n:0, until:0}; } }
function setLimit(url, v){ const K = keyOf(url); lm[K] = v; try{ v.n ? localStorage.setItem(K, JSON.stringify(v)) : localStorage.removeItem(K); }catch(e){} }

async function read(url){
  if(mem.has(url)) return mem.get(url);
  try{
    const r = await (await caches.open(STORE)).match(url);
    if(!r) return null;
    const v = {at: +r.headers.get('x-at') || 0, data: await r.json()};
    mem.set(url, v); return v;
  }catch(e){ return null; }
}
async function write(url, data){
  const at = Date.now();
  mem.set(url, {at, data});
  try{
    const c = await caches.open(STORE);
    await c.put(url, new Response(JSON.stringify(data), {headers:{'content-type':'application/json', 'x-at':String(at)}}));
    // ลิงก์กราฟมีวันที่อยู่ใน URL → ลบชุดที่หมดอายุแล้ว ไม่ให้สะสม
    for(const k of await c.keys()){
      const r = await c.match(k);
      if(r && at - (+r.headers.get('x-at') || 0) > rule(k.url).max) await c.delete(k);
    }
  }catch(e){}
}
/* ---------- สำรองจาก Longdo Water ---------- */
const LD_URL = 'https://water.longdo.com/api/v1/national', LD_TTL = 10*MIN;   // SDK ของ Longdo เองก็ขอไม่ถี่กว่า 10 นาที
RULES.push([/water\.longdo\.com/, {ttl: LD_TTL, max: 1*H}]);
/* ข้อมูลประจำสถานีของ สสน. (public/waterlevel?province_code=96 · 26 ธ.ค. 2569): id → [รหัส, ชื่อ, อำเภอ, หน่วยงาน, ตลิ่ง, ท้องน้ำ, lat, lon] · ตลิ่ง 0 = ไม่มี */
const LD_ST = {
  1085211:['SKN003','สะพานกะลูบี บ้านสายปารี','สุคิริน','สสน.',24.02,6.695,5.895713,101.76639],
  1085210:['SKN002','สะพานตาบัว บ้านยาเด๊ะ','สุคิริน','สสน.',114.1,98.498,5.827553,101.75235],
  1085209:['SKN001','สะพานไอร์ปาโจ','สุคิริน','สสน.',95.05,79.356,5.835714,101.73493],
  928:['SAY001','สุคิริน','สุคิริน','สสน.',88.52,81.475,5.939258,101.77473],
  505050:['X.274','บ้านบูเก๊ะตา','แว้ง','ชป.',23.5,17.59,5.83921,101.89231],
  2559:['X.119A','บริเวณสะพานลันตู','สุไหงโก-ลก','ชป.',9.3,1.27,6.02292,101.97524],
  505052:['X.119','บ้านมูโน๊ะ','สุไหงโก-ลก','ชป.',7,-0.3,6.07428,102.04006],
  726660:['X.199','บ้านท่าเรือ','รือเสาะ','ชป.',22.3,11.65,6.35155,101.49411],
  2582:['X.73','บ้านตันหยงมัส','ระแงะ','ชป.',14.9,9.88,6.29771,101.73167],
  2581:['X.184','บ้านซากอ','ศรีสาคร','ชป.',31.4,21,6.22716,101.49695],
  1124040:['X.73A','บ้านบองอ','ระแงะ','ชป.',26.8,20.22,6.17001,101.71303],
  1317203:['Tkol.19','ปตร.ปลายคลองโต๊ะแดง','ตากใบ','ชป.',0,-1,6.1586,102.0565],
  1317195:['Tkol.11','บ้านแว้ง','แว้ง','ชป.',0,0,5.9266,101.8841],
  1317208:['Tkol.24','ทรบ.คลองระบายสายที่ 13','ตากใบ','ชป.',0,-0.5,6.20995,102.014432],
  1317063:['BNR.03','ปตร.บางนราตอนล่าง','ตากใบ','ชป.',0,0,6.24644,102.03023],
  1317061:['BNR.01','ปตร.บางนราตอนบน','เมืองนราธิวาส','ชป.',0,0,6.41331,101.83414],
  1317204:['Tkol.20','บ้านลาแล','สุไหงโก-ลก','ชป.',0,0,6.0832,102.0112],
  1317068:['BNR.08','สะพานยะกัง','เมืองนราธิวาส','ชป.',0,-3,6.40016,101.82338],
  1317062:['BNR.02','ปตร.น้ำแบ่ง','ตากใบ','ชป.',0,0,6.331683,101.957297],
  1317198:['Tkol.14','บ้านกาวะ','สุไหงปาดี','ชป.',0,0,6.0304,101.8956],
  1317186:['Tkol.2(TX.358)','โรงเรียนบ้านปะลุกา','ตากใบ','ชป.',0,-3.5,6.180447,102.080157],
};
const nOr = v => v==null || v==='' || isNaN(+v) ? null : +v;
function fromLongdo(j, now = Date.now()){
  const data = [];
  for(const s of j?.stations || []){
    const id = String(s?.id ?? '').replace(/^tw/, ''), m = LD_ST[id];
    if(!m) continue;
    const msl = nOr(s.level), t = s.time==null ? NaN : +new Date(s.time);
    if(msl==null || s.suspect || isNaN(t) || t > now + H || now - t > 6*H) continue;   // ค่าเก่า/ผิดปกติ ไม่ใช้
    const [code, name, amphoe, agency, bank, bed, lat, lon] = m;
    data.push({
      station:{id:+id, tele_station_oldcode:code, tele_station_name:{th:name}, tele_station_lat:lat, tele_station_long:lon, min_bank:bank, ground_level:bed, critical_level_msl:nOr(s.critical)},
      geocode:{amphoe_name:{th:amphoe}, province_name:{th:'นราธิวาส'}}, agency:{agency_shortname:{th:agency}}, river_name:s.river || '', station_type:'tele_waterlevel',
      waterlevel_datetime:new Date(t + 7*H).toISOString().slice(0,16).replace('T',' '), waterlevel_msl:msl, waterlevel_msl_previous:nOr(s.previous),
      storage_percent: bank > 0 ? Math.round((msl-bed)/(bank-bed)*1e4)/100 : null, discharge:nOr(s.discharge),
      change:{d1h:nOr(s.change?.d1h), d3h:nOr(s.change?.d3h)}   // ม. ใน 1 / 3 ชม. (Longdo คิดให้ · บางสถานีไม่มี)
    });
  }
  if(!data.length) throw new Error('longdo water: no data');
  return {result:'OK', via:'longdo', data};
}
let ldBusy = null;
async function backup(){
  const old = await read(LD_URL);
  if(old && Date.now() - old.at < LD_TTL) return old.data;
  return ldBusy = ldBusy || (async () => {
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 15000);
    try{
      const r = await fetch(LD_URL, {signal: ctrl.signal});
      if(!r.ok) throw new Error('HTTP '+r.status);
      const d = fromLongdo(await r.json());
      await write(LD_URL, d);          // เก็บเฉพาะสถานีนราธิวาส ไม่เก็บทั้งประเทศ
      return d;
    }finally{ clearTimeout(tm); ldBusy = null; }
  })();
}
const newestOf = d => Math.max(0, ...(d?.data || []).map(x => +new Date(String(x.waterlevel_datetime || '').replace(' ','T') + '+07:00') || 0));
/* ดึง สสน. ไม่ได้: เลือกชุดที่ค่าวัดใหม่กว่าระหว่างชุดเดิมในเครื่องกับ Longdo */
async function rescue(url, spare){
  if(!/\/public\/waterlevel\?province_code=96\b/.test(url)) return spare;
  try{ const d = await backup(); return spare && newestOf(spare) >= newestOf(d) ? spare : d; }
  catch(e){ console.warn('longdo water', e); return spare; }
}

/* กราฟ 3 วันของสถานี (id ของ สสน.) จาก Longdo Water · ใช้เมื่อกราฟของ สสน. ดึงไม่ได้
   Longdo มีให้เลือกแค่ 1 / 7 วัน → ขอ 7 วันแล้วตัดเหลือ 3 วัน · จัดเป็นช่องรายชั่วโมงแบบเดียวกับกราฟ สสน.
   ชั่วโมงที่ไม่มีค่า = null เส้นกราฟขาดช่วงตามจริง */
function hourly(points, now = Date.now()){
  const slot = new Map();
  for(const [t, v] of points || []) if(nOr(v)!=null && t > now - 72*H && t <= now + H) slot.set(Math.floor(t/H), +v);   // เรียงเก่า→ใหม่ ชั่วโมงเดียวกันใช้ค่าล่าสุด
  if(slot.size < 2) throw new Error('longdo water: no history');
  const ks = [...slot.keys()], a = Math.min(...ks), z = Math.max(...ks);
  return Array.from({length: z-a+1}, (_, i) => ({t: (a+i)*H, v: slot.get(a+i) ?? null}));
}
async function history(id, timeout = 15000){
  const url = `https://water.longdo.com/api/v1/history/tw${encodeURIComponent(id)}?days=7`, old = await read(url);
  if(old && Date.now() - old.at < LD_TTL) return old.data;
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
  try{
    const r = await fetch(url, {signal: ctrl.signal});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const d = hourly((await r.json()).points);
    write(url, d);
    return d;
  }catch(e){
    if(old && Date.now() - old.at <= rule(url).max) return old.data;
    throw e;
  }finally{ clearTimeout(tm); }
}

/* ---------- ประวัติระดับน้ำในเครื่องผู้ใช้ ----------
   กราฟย้อนหลังของ สสน. ดึงไม่ได้ระหว่างถูกพัก (429) จึงเก็บค่าที่ได้แต่ละรอบไว้คิดแนวโน้มเอง
   ไม่มีคำขอเพิ่ม · เริ่มใช้ได้เมื่อมีค่าห่างกันราว 1 ชม. (เปิดหน้าค้างไว้ หรือกลับมาเปิดใหม่) */
const HIST = 'nf_wl_hist', HIST_MAX = 12*H;
let hist = null;
const getHist = () => { if(!hist){ try{ hist = JSON.parse(localStorage.getItem(HIST) || '{}') || {}; }catch(e){ hist = {}; } } return hist; };
function remember(d){
  const h = getHist(), now = Date.now(); let n = 0;
  for(const x of d?.data || []){
    const id = x.station?.id, v = nOr(x.waterlevel_msl), t = +new Date(String(x.waterlevel_datetime || '').replace(' ','T') + '+07:00');
    if(!id || v==null || isNaN(t) || now - t > HIST_MAX || t > now + H) continue;
    const a = h[id] = (h[id] || []).filter(p => now - p[0] <= HIST_MAX);
    if(a.some(p => Math.abs(p[0]-t) < 8*MIN)) continue;
    a.push([t, v]); a.sort((p, q) => p[0]-q[0]); n++;
  }
  if(n) try{ localStorage.setItem(HIST, JSON.stringify(h)); }catch(e){}
  return d;
}
/* ม./ชม. จากค่าที่เก็บไว้ช่วง 3.5 ชม. ล่าสุด · ช่วงสั้นกว่า 50 นาที หรือค่าล่าสุดเก่าเกิน 2 ชม. = null */
function histRate(id, now = Date.now()){
  const a = getHist()[id] || [], z = a[a.length-1];
  if(!z || now - z[0] > 2*H) return null;
  const w = a.filter(p => z[0] - p[0] <= 3.5*H), dt = (z[0] - w[0][0]) / H;
  return dt < 50/60 ? null : (z[1] - w[0][1]) / dt;
}

const err429 = () => Object.assign(new Error('HTTP 429'), {status:429});

async function load(url, timeout){
  const R = rule(url), old = await read(url), age = old ? Date.now() - old.at : Infinity;
  if(age < (R.idle && old && R.isIdle(old.data) ? R.idle : R.ttl)) return old.data;
  const spare = () => age <= R.max ? old.data : null;
  if(Date.now() < limit(url).until){ const d = await rescue(url, spare()); if(d) return d; throw err429(); }
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
  try{
    const viaProxy = PROXY && R.proxy && /province_code=96\b/.test(url);
    let r = viaProxy ? await fetch(PROXY + R.proxy, {signal: ctrl.signal}).catch(e => { if(ctrl.signal.aborted) throw e; return null; }) : null;
    if(!r || r.status === 503 || r.status === 404) r = await fetch(url, {signal: ctrl.signal});
    if(r.status === 429){
      const L = limit(url), n = Math.min(L.n + 1, STEPS.length);
      // หลายคำขอที่ยิงพร้อมกันแล้วโดนพร้อมกัน นับเป็นครั้งเดียว
      if(Date.now() >= L.until) setLimit(url, {n, until: Date.now() + STEPS[n-1]*MIN});
      throw err429();
    }
    if(!r.ok) throw Object.assign(new Error('HTTP '+r.status), {status:r.status});
    let data = await r.json();
    if(R.slim) data = R.slim(data);
    if(data?.offline) throw new Error('offline');
    if(R.proxy && Array.isArray(data?.data) && !data.data.length && /waterlevel\?/.test(url)) throw new Error('empty');
    if(limit(url).n) setLimit(url, {n:0, until:0});
    write(url, data);
    return data;
  }catch(e){
    clearTimeout(tm);
    const d = await rescue(url, spare()); if(d) return d;
    throw e;
  }finally{ clearTimeout(tm); }
}
function get(url, timeout){
  if(!inflight.has(url)) inflight.set(url, load(url, timeout || 20000).then(d => /\/public\/waterlevel\?province_code=96\b/.test(url) ? remember(d) : d).finally(() => inflight.delete(url)));
  return inflight.get(url);
}
window.ThaiWater = {is, get, fromLongdo, history, hourly, histRate, limitedUntil: url => limit(url || '').until};
})();
