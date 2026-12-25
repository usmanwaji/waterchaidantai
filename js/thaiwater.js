/* js/thaiwater.js · ตัวกลางเรียก API thaiwater (สสน.) ของทุกหน้า
 * thaiwater จำกัดจำนวนคำขอ (HTTP 429 client_ratelimit) ไฟล์นี้ทำให้เว็บเราขอน้อยลงและหยุดเมื่อถูกบอกให้หยุด:
 *   · เก็บคำตอบไว้ในเครื่องผู้ใช้ (Cache API) ใช้ร่วมกันทุกหน้า/ทุกแท็บ ขอใหม่เมื่อครบอายุของข้อมูลชนิดนั้น
 *   · คำขอซ้ำที่กำลังรออยู่ใช้ผลเดียวกัน
 *   · เจอ 429 → พักทุกคำขอไป thaiwater 5 → 10 → 20 → 40 → 60 นาที (กดรีเฟรชก็ไม่ขอเพิ่ม)
 *   · ระหว่างพัก/ล่ม ตอบชุดล่าสุดที่ยังไม่เกิน max · แต่ละสถานีมีเวลาวัดของตัวเอง หน้าเว็บตัดค่าเก่าเกิน 6 ชม. ออกเอง
 *
 * PROXY: ที่อยู่ Worker thaiwater-proxy (thaiwater-proxy.worker.js) · ว่าง = ปิด ให้หน้าเว็บขอตรงแบบเดิม
 *        ใส่เมื่อ สสน. อนุญาตให้ดึงผ่านเซิร์ฟเวอร์กลางแล้วเท่านั้น
 */
(function(){
'use strict';
const PROXY = '';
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
const DEF = {ttl: 5*MIN, max: 1*H};
const STORE = 'thaiwater-data', KEY = 'nf_tw_limit';
const STEPS = [5, 10, 20, 40, 60];
const mem = new Map(), inflight = new Map();

const is = url => /^https:\/\/api-v3\.thaiwater\.net\/api\//.test(url);
const rule = url => (RULES.find(([re]) => re.test(url)) || [0, DEF])[1];
function limit(){ try{ return JSON.parse(localStorage.getItem(KEY) || 'null') || {n:0, until:0}; }catch(e){ return limit.m || {n:0, until:0}; } }
function setLimit(v){ limit.m = v; try{ v.n ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); }catch(e){} }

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
  if(age < R.ttl) return old.data;
  const spare = () => age <= R.max ? old.data : null;
  if(Date.now() < limit().until){ const d = spare(); if(d) return d; throw err429(); }
  const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), timeout);
  try{
    const viaProxy = PROXY && R.proxy && /province_code=96\b/.test(url);
    const r = await fetch(viaProxy ? PROXY + R.proxy : url, {signal: ctrl.signal});
    if(r.status === 429){
      const L = limit(), n = Math.min(L.n + 1, STEPS.length);
      // หลายคำขอที่ยิงพร้อมกันแล้วโดนพร้อมกัน นับเป็นครั้งเดียว
      if(Date.now() >= L.until) setLimit({n, until: Date.now() + STEPS[n-1]*MIN});
      throw err429();
    }
    if(!r.ok) throw Object.assign(new Error('HTTP '+r.status), {status:r.status});
    const data = await r.json();
    if(data?.offline) throw new Error('offline');
    if(limit().n) setLimit({n:0, until:0});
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
window.ThaiWater = {is, get, limitedUntil: () => limit().until};
})();
