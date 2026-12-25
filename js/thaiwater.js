/* js/thaiwater.js · ตัวกลางเรียก API thaiwater (สสน.) และโทรมาตร ทน. ของทุกหน้า
 * thaiwater จำกัดจำนวนคำขอ (HTTP 429 client_ratelimit) ไฟล์นี้ทำให้เว็บเราขอน้อยลงและหยุดเมื่อถูกบอกให้หยุด:
 *   · เก็บคำตอบไว้ในเครื่องผู้ใช้ (Cache API) ใช้ร่วมกันทุกหน้า/ทุกแท็บ ขอใหม่เมื่อครบอายุของข้อมูลชนิดนั้น
 *   · คำขอซ้ำที่กำลังรออยู่ใช้ผลเดียวกัน
 *   · เจอ 429 → พักทุกคำขอไป thaiwater 5 → 10 → 20 → 40 → 60 นาที (กดรีเฟรชก็ไม่ขอเพิ่ม)
 *   · ระหว่างพัก/ล่ม ตอบชุดล่าสุดที่ยังไม่เกิน max · แต่ละสถานีมีเวลาวัดของตัวเอง หน้าเว็บตัดค่าเก่าเกิน 6 ชม. ออกเอง
 *
 * PROXY: Worker thaiwater-proxy ดึงระดับน้ำ/ฝนนราธิวาสทุก 15 นาทีตามที่ตกลงกับ สสน. แล้วแจกทุกคน
 *        Worker ยังไม่ deploy / ยังไม่เปิด (404, 503, ติดต่อไม่ได้) → ขอตรงแบบเดิม · Worker ตอบ 429 → พัก ไม่ขอตรงซ้ำ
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
const err429 = () => Object.assign(new Error('HTTP 429'), {status:429});

async function load(url, timeout){
  const R = rule(url), old = await read(url), age = old ? Date.now() - old.at : Infinity;
  if(age < (R.idle && old && R.isIdle(old.data) ? R.idle : R.ttl)) return old.data;
  const spare = () => age <= R.max ? old.data : null;
  if(Date.now() < limit(url).until){ const d = spare(); if(d) return d; throw err429(); }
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
    if(limit(url).n) setLimit(url, {n:0, until:0});
    write(url, data);
    return data;
  }catch(e){
    const d = spare(); if(d) return d;
    throw e;
  }finally{ clearTimeout(tm); }
}
function get(url, timeout){
  if(!inflight.has(url)) inflight.set(url, load(url, timeout || 20000).finally(() => inflight.delete(url)));
  return inflight.get(url);
}
window.ThaiWater = {is, get, limitedUntil: url => limit(url || '').until};
})();
