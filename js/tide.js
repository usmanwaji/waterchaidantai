/* js/tide.js · แถบน้ำทะเลหนุน (หน้าแรก)
 *
 * แหล่งข้อมูล (ของ สสน. ทั้งคู่ ดึงตรงจากเครื่องผู้ใช้เหมือนรายงานน้ำท่วมฉับพลันในหน้าแผนที่):
 *   1) ตารางน้ำขึ้นน้ำลง  https://fews2.hii.or.th/model-output/data_portal/tide_table/summary.txt
 *      CSV วันละแถวต่อสถานี: code, ชื่อไทย, ชื่ออังกฤษ, lat, long, date, max_value, max_time,
 *      min_value, min_time, time_0000, time_0400, time_0800, time_1200, time_1600, time_2000 (เมตร)
 *      นราธิวาสมีสถานีเดียวคือ N21 ปากน้ำบางนรา (อ.เมือง) · ตากใบไม่มีสถานีของตัวเอง ใช้ N21 แทน
 *      ไฟล์มีเฉพาะวันเดียว (ไม่มีล่วงหน้า) และเปลี่ยนวันช้ากว่าเที่ยงคืน → ถ้าวันที่ไม่ใช่วันนี้ บอกวันที่ของตารางตรง ๆ
 *      ค่าเทียบระดับอ้างอิงของสถานี ใช้ดูว่าน้ำขึ้น-ลงเมื่อไร ไม่ใช่ความลึกของน้ำ
 *   2) สถานะคลื่นพายุซัดฝั่ง (storm surge) ชุดเดียวกับชั้น "น้ำทะเล" ในหน้าแผนที่ (map.js loadSea)
 *
 * การเตือน "น้ำหลากเจอน้ำทะเลหนุน" เป็นเกณฑ์ของเว็บนี้เอง (ไม่ใช่ประกาศทางการ):
 *   ช่วงน้ำขึ้นสูงของวัน ตรงกับ (ก) ระดับน้ำที่ X.73 (ลุ่มน้ำบางนรา) หรือ X.119A (ลุ่มน้ำโก-ลก) ถึงเส้นเฝ้าระวัง
 *   หรือ (ข) ฝนพยากรณ์วันนี้ของ อ.เมืองนราธิวาส/ตากใบ ถึงเกณฑ์ฝนตกหนักของกรมอุตุฯ (35 มม./วัน)
 *   หรือ (ค) สสน. ขึ้นสถานะเตือนคลื่นพายุซัดฝั่งที่ชายฝั่งนราธิวาส
 */
(function(){
'use strict';

const TIDE_URL  = 'https://fews2.hii.or.th/model-output/data_portal/tide_table/summary.txt';
const SURGE_URL = 'https://api.hii.or.th/tiservice/v1/ws/cEniGCuZcTBSa3xj4A8PY187BhpExTfE/model/stromsurge/station_info';
const STATION   = 'N21';                              // ปากน้ำบางนรา
const BBOX      = {s:5.6, n:6.75, w:101.4, e:102.3};  // ชายฝั่งนราธิวาส
const HIGH_WIN_H = 3;                                  // ± ชม. รอบเวลาน้ำขึ้นสูงสุด ถือเป็น "ช่วงน้ำขึ้นสูง"
const RAIN_HEAVY = 35;                                 // มม./วัน เกณฑ์ฝนตกหนัก กรมอุตุฯ (ชุดเดียวกับ criteria.js)

const n = v => { const x = parseFloat(v); return isNaN(x) ? null : x; };
const esc = s => String(s??'').replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const hm = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t||'').trim()); return m ? +m[1] + +m[2]/60 : null; };
const TH_MON = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const thDate = ymd => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd||''); return m ? `${+m[3]} ${TH_MON[+m[2]-1]}` : (ymd||''); };
const fmtM = v => v==null ? '–' : (v<0?'−':'') + Math.abs(v).toFixed(2);
const fmtT = h => { const hh = Math.floor(h), mm = Math.round((h-hh)*60); return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`; };

/* เวลาไทยตอนนี้ → {ymd:'2026-12-24', h:0.27} */
function bkkNow(d = new Date()){
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    .formatToParts(d).map(x=>[x.type,x.value]));
  return {ymd:`${p.year}-${p.month}-${p.day}`, h:+p.hour + +p.minute/60};
}

/* อ่าน CSV ตารางน้ำ คืนแถวของสถานีที่ต้องการ (รองรับทั้งแบบมีและไม่มีเครื่องหมายคำพูด) */
function parseTide(txt, code = STATION){
  const lines = String(txt||'').split(/\r?\n/).filter(l=>l.trim());
  if(lines.length < 2) return null;
  const split = l => l.split(',').map(c=>c.trim().replace(/^"|"$/g,''));
  const head = split(lines[0]);
  const ix = k => head.indexOf(k);
  for(const l of lines.slice(1)){
    const c = split(l);
    if(c[ix('code')] !== code) continue;
    const pts = [0,4,8,12,16,20].map(h=>({h, v:n(c[ix('time_'+String(h).padStart(2,'0')+'00')])})).filter(p=>p.v!=null);
    const row = {
      code, name:c[ix('station.name.TH')] || code, date:c[ix('date')],
      max:n(c[ix('max_value')]), maxH:hm(c[ix('max_time')]),
      min:n(c[ix('min_value')]), minH:hm(c[ix('min_time')]), pts
    };
    if(row.max==null || row.maxH==null) return null;
    return row;
  }
  return null;
}

/* สถานะคลื่นพายุซัดฝั่งที่ชายฝั่งนราธิวาส: {warn:bool, names:[...]} หรือ null ถ้าไม่มีข้อมูล */
function parseSurge(j){
  const rows = (j?.data?.station || []).filter(d=>{
    const la = n(d.lat), lo = n(d.lon);
    return la!=null && lo!=null && la>=BBOX.s && la<=BBOX.n && lo>=BBOX.w && lo<=BBOX.e;
  });
  if(!rows.length) return null;
  const warn = rows.filter(d=>d.warning?.level === 1);
  return {warn: warn.length>0, names:(warn.length?warn:rows).map(d=>d.name_TH||d.name_EN||'').filter(Boolean)};
}

/* ประเมินว่าช่วงน้ำขึ้นสูงตรงกับน้ำหลากหรือไม่
   ctx = {rivers:[{code,name,amphoe,cur,warn,bank}], rain:[{amphoe,mm}], now:{ymd,h}} */
function assess(row, surge, ctx = {}){
  const now = ctx.now || bkkNow();
  const today = row && row.date === now.ymd;
  const hiLeft = today ? row.maxH - now.h : null;            // ชม. ถึงน้ำขึ้นสูงสุด (ติดลบ = ผ่านไปแล้ว)
  const inHigh = today && hiLeft > -HIGH_WIN_H;              // ยังไม่พ้นช่วงน้ำขึ้นสูงของวันนี้
  const rivers = (ctx.rivers||[]).filter(r=>r.cur!=null && r.warn!=null && r.cur >= r.warn);
  const rain = (ctx.rain||[]).filter(r=>r.mm!=null && r.mm >= RAIN_HEAVY);
  const why = [];
  rivers.forEach(r=>why.push(`${r.code} ${r.name} ${r.cur >= r.bank ? 'ล้นตลิ่ง' : 'ถึงเส้นเฝ้าระวัง'}`));
  rain.forEach(r=>why.push(`ฝนพยากรณ์ อ.${r.amphoe} ${Math.round(r.mm)} มม. วันนี้`));
  const flood = why.length > 0;
  const sw = surge?.warn === true;
  let lv = 'normal', head;
  if(sw && flood){ lv = 'danger'; head = 'น้ำหลากอาจเจอน้ำทะเลหนุน'; }
  else if(flood && inHigh){ lv = 'warn'; head = 'ช่วงน้ำขึ้นสูงตรงกับน้ำมาก น้ำระบายลงทะเลช้า'; }
  else if(sw){ lv = 'warn'; head = 'สสน. เตือนคลื่นพายุซัดฝั่ง'; }
  else if(flood){ lv = 'watch'; head = today ? 'น้ำมาก แต่พ้นช่วงน้ำขึ้นสูงของวันนี้แล้ว' : 'น้ำมาก · ยังไม่มีตารางน้ำของวันนี้ให้เทียบ'; }
  else { head = 'ยังไม่พบน้ำหลากตรงกับช่วงน้ำขึ้นสูง'; }
  return {lv, head, why, today, hiLeft, inHigh, surgeWarn:sw};
}

/* กราฟเส้นเล็ก 0-24 น. จากค่าทุก 4 ชม. + จุดสูงสุด/ต่ำสุด (เส้นต่อจุดตรง ๆ ไม่ได้คำนวณค่าระหว่างจุด) */
function svgCurve(row, nowH){
  const pts = [...row.pts];
  if(row.maxH!=null) pts.push({h:row.maxH, v:row.max, k:'max'});
  if(row.minH!=null && row.min!=null) pts.push({h:row.minH, v:row.min, k:'min'});
  const uniq = [...new Map(pts.sort((a,b)=>a.h-b.h || (a.k?1:-1)).map(p=>[p.h,p])).values()];
  const vs = uniq.map(p=>p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = (hi-lo) || 1;
  const W = 320, H = 86, L = 6, R = 6, T = 14, B = 18;
  const x = h => L + (W-L-R) * h/24, y = v => T + (H-T-B) * (1 - (v-lo)/span);
  const line = uniq.map((p,i)=>`${i?'L':'M'}${x(p.h).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(uniq.at(-1).h).toFixed(1)},${H-B} L${x(uniq[0].h).toFixed(1)},${H-B} Z`;
  const ticks = [0,6,12,18,24].map(h=>`<text x="${x(h)}" y="${H-4}" text-anchor="${h===0?'start':h===24?'end':'middle'}">${String(h).padStart(2,'0')}</text>`).join('');
  const mk = uniq.filter(p=>p.k).map(p=>`<circle cx="${x(p.h).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5" class="${p.k}"/>`
    + `<text x="${x(p.h).toFixed(1)}" y="${(p.k==='max'?y(p.v)-5:y(p.v)+12).toFixed(1)}" text-anchor="middle" class="lb">${fmtT(p.h)}</text>`).join('');
  const now = nowH==null ? '' : `<line x1="${x(nowH).toFixed(1)}" x2="${x(nowH).toFixed(1)}" y1="${T-6}" y2="${H-B}" class="now"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="tide-svg" role="img" aria-label="กราฟระดับน้ำทะเลคาดการณ์ทั้งวัน ปากแม่น้ำบางนรา">
    <path d="${area}" class="ar"/><path d="${line}" class="ln"/>${now}${mk}${ticks}</svg>`;
}

/* HTML ของเนื้อการ์ด */
function render(row, surge, ctx = {}){
  if(!row) return `<div class="tide-empty">โหลดตารางน้ำขึ้นน้ำลงของ สสน. ไม่สำเร็จ · ดูที่ <a href="https://web-v4.thaiwater.net/storm_surge" target="_blank" rel="noopener">thaiwater.net ↗</a></div>`;
  const now = ctx.now || bkkNow();
  const a = assess(row, surge, {...ctx, now});
  const left = a.hiLeft;
  const when = !a.today ? `ตารางของวันที่ ${thDate(row.date)} (ยังไม่มีของวันนี้)`
    : left > 0.25 ? (m => `อีก ${m>=60 ? Math.floor(m/60)+' ชม.' : ''}${m%60 ? ' '+(m%60)+' นาที' : ''}`.replace('อีก  ','อีก '))(Math.round(left*60))
    : left > -1 ? 'ตอนนี้' : 'ผ่านไปแล้ววันนี้';
  const LV = {normal:'var(--st-normal)', watch:'var(--st-watch)', warn:'var(--st-warn)', danger:'var(--st-danger)'};
  const surgeTxt = surge==null ? '<span class="tide-chip na">คลื่นพายุซัดฝั่ง: ไม่มีข้อมูล</span>'
    : surge.warn ? `<span class="tide-chip bad">คลื่นพายุซัดฝั่ง: เตือน (${esc(surge.names.join(', '))})</span>`
    : '<span class="tide-chip ok">คลื่นพายุซัดฝั่ง: ปกติ</span>';
  return `<div class="tide-top">
      <div class="tide-big"><span class="k">น้ำขึ้นสูงสุด</span><b>${fmtT(row.maxH)} น.</b><span class="v">${fmtM(row.max)} ม.</span><span class="w">${when}</span></div>
      <div class="tide-big lo"><span class="k">น้ำลงต่ำสุด</span><b>${row.minH!=null?fmtT(row.minH)+' น.':'–'}</b><span class="v">${fmtM(row.min)} ม.</span><span class="w">ช่วงน้ำลง</span></div>
    </div>
    ${svgCurve(row, a.today ? now.h : null)}
    ${a.lv==='normal' ? '' : `<div class="tide-flag" style="--lv:${LV[a.lv]}"><b>${esc(a.head)}</b>${a.why.length?`<span>${esc(a.why.join(' · '))}</span>`:''}</div>`}
    <div class="tide-chips">${surgeTxt}</div>`;
}

/* cache:'no-store' ไม่ให้เบราว์เซอร์ตอบด้วยไฟล์ที่เก็บไว้ (เคยค้างตารางของเมื่อวานหลังเปลี่ยนวัน) */
async function getText(url, ms = 15000){
  const c = new AbortController(), t = setTimeout(()=>c.abort(), ms);
  try{ const r = await fetch(url, {signal:c.signal, cache:'no-store'}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.text(); }
  finally{ clearTimeout(t); }
}
/* โหลดทั้งสองแหล่ง · ตารางน้ำพลาด → row null · storm surge พลาด → surge null (การ์ดยังแสดงตารางน้ำได้) */
async function load(){
  const [t, s] = await Promise.allSettled([getText(TIDE_URL), getText(SURGE_URL).then(x=>JSON.parse(x))]);
  return {row: t.status==='fulfilled' ? parseTide(t.value) : null, surge: s.status==='fulfilled' ? parseSurge(s.value) : null};
}

const api = {load, parseTide, parseSurge, assess, render, bkkNow, RAIN_HEAVY, HIGH_WIN_H, STATION};
if(typeof window !== 'undefined') window.Tide = api;
if(typeof module !== 'undefined') module.exports = api;
})();
