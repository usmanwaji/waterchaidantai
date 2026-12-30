/* js/criteria.js · เกณฑ์กลางสำหรับการเตือนน้ำท่วม
 * ใช้ร่วมกันระหว่าง forecast.html (คาดการณ์รายสถานี) และ index.html (อำเภอที่ต้องเฝ้าระวัง)
 * แก้ที่นี่ที่เดียว ทั้งสองหน้าจะเปลี่ยนตาม ไม่หลุดกันเหมือนตอนที่ต่างคนต่างมีเกณฑ์ของตัวเอง
 *
 * หลักคิด: "ฝนคือต้นเหตุ ดินและระดับน้ำคือตัวเร่ง"
 * ดินอิ่มน้ำหรือสถานีน้ำมาก จะยกระดับความเสี่ยงได้ก็ต่อเมื่อมีฝนหนักจริงในพยากรณ์
 * ลำพังดินชื้นในฤดูที่ฝนไม่ตก ไม่ทำให้เกิดน้ำท่วม จึงต้องไม่ขึ้นสีเตือน
 */
(function(){
'use strict';

const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };

const CRIT = {
  /* ---- ระดับน้ำรายสถานี (ใช้ใน forecast.html) ---- */
  RISE_MIN:   0.02,   // ม./ชม. · ถือว่า "กำลังขึ้น" (12 ซม. ใน 6 ชม.)
  RISE_FAST:  0.05,   // ม./ชม. · ถือว่า "ขึ้นเร็ว" (30 ซม. ใน 6 ชม.)
  FALL_MIN:  -0.02,   // ม./ชม. · ถือว่า "กำลังลด"
  PCT_HIGH:   85,     // % ของตลิ่ง · น้ำมากใกล้ตลิ่ง แม้ทรงตัวก็เฝ้าระวัง
  PCT_RISE:   70,     // % ของตลิ่ง · "น้ำมาก" (เกณฑ์ สสน.) ใช้ร่วมกับน้ำกำลังขึ้น
  PCT_MID:    50,     // % ของตลิ่ง · ใช้ร่วมกับน้ำขึ้นเร็ว
  PCT_NEAR:   90,     // % ของตลิ่ง · "ใกล้ล้นตลิ่ง"
  STALE_H:    6,      // ชม. · ข้อมูลเก่ากว่านี้ไม่ใช้คาดการณ์ และไม่นับเป็น "ตอนนี้"

  /* ---- ฝนพยากรณ์รายวัน (เกณฑ์กรมอุตุนิยมวิทยา) ---- */
  RAIN1_HEAVY: 35,    // มม./วัน · "ฝนตกหนัก"
  RAIN1_VHEAVY: 90,   // มม./วัน · "ฝนตกหนักมาก"
  RAIN1_MID:   60,    // มม./วัน · หนักค่อนไปทางหนักมาก
  /* ฝนสะสม 3 วันติดกัน คือตัวชี้น้ำท่วมที่ดีกว่าฝนรวมทั้งสัปดาห์
     ฝนรวม 250 มม. ที่กระจาย 7 วัน ไม่อันตรายเท่า 200 มม. ใน 3 วัน */
  RAIN3F_LOW:  70,    // มม./3 วันพยากรณ์ · เริ่มต้องมอง
  RAIN3F_MID: 120,
  RAIN3F_HIGH:200,

  /* ---- ฝนสะสม 3 วันที่ผ่านมา = ดินอิ่มน้ำ (สสน.) ---- */
  SOIL_MOIST:  80,
  SOIL_WET:   150,
  SOIL_SAT:   250,

  RAIN3D: [           // ใช้แสดงป้ายดัชนีดินอิ่มน้ำ
    {min:250, color:'var(--st-danger)', short:'อิ่มน้ำมาก',  long:'อิ่มน้ำมาก เสี่ยงสูง'},
    {min:150, color:'var(--st-warn)',   short:'อิ่มน้ำ',     long:'อิ่มน้ำ เฝ้าระวัง'},
    {min:80,  color:'var(--st-watch)',  short:'ชื้นปานกลาง', long:'ชื้นปานกลาง'},
    {min:0,   color:'var(--st-normal)', short:'ปกติ',        long:'ปกติ'}
  ],

  /* ---- ฝนสะสมรายวันคาดการณ์รายอำเภอ ----
     เกณฑ์ตามแผนที่เสี่ยงภัยรายอำเภอ กรมอุตุนิยมวิทยา (hpc.tmd.go.th/riskmap-district)
     ใช้ชุดเดียวกับต้นทาง เพื่อให้สีบนหน้านี้ตรงกับที่เจ้าหน้าที่เห็นในเว็บกรมอุตุฯ */
  TMD_RISK: [
    {min:250, color:'#880E4F',           short:'วิกฤต',     long:'วิกฤต (>250 มม./วัน)'},
    {min:125, color:'var(--st-danger)',  short:'เสี่ยงสูง', long:'เสี่ยงสูง (125-250 มม./วัน)'},
    {min:65,  color:'var(--st-warn)',    short:'เสี่ยง',    long:'เสี่ยง (65-125 มม./วัน)'},
    {min:35,  color:'var(--st-watch)',   short:'ปานกลาง',   long:'ปานกลาง (35-65 มม./วัน)'},
    {min:0,   color:'var(--st-normal)',  short:'ต่ำ',       long:'ต่ำ (0-35 มม./วัน)'}
  ]
};

function rainClass(mm){
  if(mm==null) return {color:'var(--ink-3)', short:'ไม่มีข้อมูล', long:'ไม่มีข้อมูล'};
  return CRIT.RAIN3D.find(r => mm >= r.min);
}

/* ตัดคำนำหน้าจังหวัด: สสน. ส่งมาทั้ง "นราธิวาส" และ "จ.นราธิวาส" */
const provName = s => String(s||'').trim().replace(/^(จังหวัด|จ\.)\s*/, '');

/* รายงานตำบลเสี่ยงน้ำท่วมฉับพลันของ สสน. (flashflood_report.txt)
   คอลัมน์: รหัสตำบล, จังหวัด, อำเภอ, ตำบล, FFPI, ฝนสะสม 1 วันล่วงหน้า, สถานีโทรมาตร, ลุ่มน้ำ
   ค่าตัวเลขไม่ได้ครอบด้วยเครื่องหมายคำพูด จึงแยกทั้งแบบมีและไม่มี
   ไฟล์ต้นทางขาดกลางคันได้ (เคยเหลือ 7 ไบต์) → โยน error ไม่ใช่ตอบว่า "ไม่มีพื้นที่เสี่ยง" */
function flashFloodRows(txt, provSet){
  const lines = String(txt||'').split(/\r?\n/).filter(l=>l.trim())
    .map(l=>(l.match(/"[^"]*"|[^,]+/g)||[]).map(c=>c.replace(/^"|"$/g,'').trim()));
  if(!lines.some(c=>c.length >= 6)) throw new Error('flashflood report: incomplete file');
  return lines.slice(1).filter(c=>c.length>=6 && provSet.has(provName(c[1])));
}

/* ระดับเสี่ยงจากฝนสะสม "รายวัน" ตามเกณฑ์กรมอุตุฯ (ใช้กับฝนคาดการณ์รายอำเภอ) */
function tmdRainClass(mm){
  if(mm==null) return {color:'var(--ink-3)', short:'ไม่มีข้อมูล', long:'ไม่มีข้อมูล'};
  return CRIT.TMD_RISK.find(r => mm >= r.min);
}

/* ระดับตลิ่งที่ใช้ได้: min_bank ถ้า > 0 · ถ้าไม่มี (สถานี ชป. ส่ง 0) ค่อยใช้ค่าต่ำสุดของตลิ่งซ้าย/ขวาที่ > 0
   ไม่เอา min ของทั้งสามค่า เพราะบางสถานีมีตลิ่งซ้าย/ขวาผิด
   เช่น บ้านนาสีทอง min_bank 39.9 แต่ซ้าย/ขวา 6.3 ซึ่งจะกลายเป็นล้นตลิ่งตลอดเวลา */
function validBank(minBank, left, right){
  const mb = num(minBank);
  if(mb!=null && mb > 0) return mb;
  const v = [left, right].map(num).filter(x => x!=null && x > 0);
  return v.length ? Math.min(...v) : null;
}

/* % ความจุลำน้ำ · ใช้ค่าที่หน่วยงานส่งมาก่อน ถ้าไม่มีจึงคำนวณจากพื้นท้องน้ำถึงตลิ่ง */
function fillPct(s){
  if(s.pct!=null) return s.pct;
  if(s.msl!=null && s.bank!=null && s.ground!=null && s.bank > s.ground)
    return (s.msl - s.ground) / (s.bank - s.ground) * 100;
  return null;
}

/* สถานะจาก "ระดับน้ำปัจจุบัน" อย่างเดียว (ไม่ใช้แนวโน้ม)
   ใช้ได้กับสถานีที่ไม่มีกราฟย้อนหลัง เช่น สถานีกรมชลประทาน */
function stationLevel(s){
  if(s.msl==null) return 'na';
  // ล้นตลิ่งต้องมีตลิ่งที่ถูกต้อง และถ้าหน่วยงานส่ง % มาเองต้องสอดคล้องกัน
  if(s.bank!=null && s.msl >= s.bank && (s.pct==null || s.pct >= 100)) return 'over';
  const p = fillPct(s);
  if(p!=null && p >= CRIT.PCT_HIGH) return 'high';
  return 'normal';
}

/* ---------- สถานะระดับน้ำที่หน้าแรกและหน้าแผนที่ใช้ร่วมกัน (ทุกแหล่ง) ----------
   s = {cur, bank, pct, approx, warn, alert}
     pct    % ของตลิ่ง · approx = true เมื่อเป็นค่าประมาณ (ปภ. ระดับ ÷ ตลิ่ง ไม่รู้ท้องน้ำ) จึงไม่ใช้เกณฑ์ 85%
     warn   เส้นเฝ้าระวังของหน่วยงาน (โทรมาตร/อุทกวิทยา ชป. · ทน.)
     code   รหัสสถานี · อุทกวิทยา ชป. (X.…) รู้ท้องน้ำจาก BED จึงใช้ 85% ของความจุเป็นเส้นเฝ้าระวังเส้นเดียว (เจ้าของเว็บกำหนด 26 ธ.ค. 2569)
     alert  ระดับเตือนของ ปภ. 1 ปกติ · 2 เฝ้าระวัง · 3 เตรียมรับมือ · 4-5 อพยพ
   over    ถึงตลิ่ง
   near    ≥ 90% ของตลิ่ง หรือ ปภ. ประกาศเตรียมรับมือขึ้นไป
   watch   ≥ 85% ของตลิ่ง หรือถึงเส้นเฝ้าระวังของหน่วยงาน
   normal  ต่ำกว่าทั้งหมด · unknown มีค่าแต่ไม่มีเกณฑ์ให้เทียบ · na ไม่มีค่า */
/* ท้องน้ำ (ม.รทก.) ของสถานีอุทกวิทยา ชป. จาก ground_level ของ สสน. · hyd-app ไม่ให้ค่านี้มา */
const BED = {'X.73':9.88, 'X.73A':20.22, 'X.119':-0.3, 'X.119A':1.27, 'X.184':21, 'X.199':11.65, 'X.274':17.59};
const bedOf = code => BED[String(code||'').trim()] ?? null;
/* ระดับน้ำ (ม.) ที่เริ่มเฝ้าระวัง = 85% ของความจุ · ใช้วาดเส้นเหลือง · ไม่รู้ท้องน้ำ = null */
function watchLine(code, bank){
  const bed = bedOf(code);
  return bed!=null && bank > bed ? bed + (bank - bed) * CRIT.PCT_HIGH / 100 : null;
}
function status(s){
  const {cur, bank, alert} = s, bed = bedOf(s.code);
  const known = bed!=null && bank > bed;
  const pct = s.pct ?? (known && cur!=null ? (cur - bed) / (bank - bed) * 100 : null), warn = known ? null : s.warn;
  if(cur==null) return 'na';
  if(bank!=null ? cur >= bank && (pct==null || pct >= 100) : pct!=null && pct > 100) return 'over';
  if((pct!=null && pct >= CRIT.PCT_NEAR) || alert >= 3) return 'near';
  if((pct!=null && !s.approx && pct >= CRIT.PCT_HIGH) || alert === 2) return 'watch';
  if(warn!=null && (bank==null || warn < bank) && cur >= warn) return 'watch';
  return bank==null && pct==null && warn==null && !alert ? 'unknown' : 'normal';
}

/* สถานีเตือนภัย ทน. (EWS) ที่อยู่จุดเดียวกับสถานีอื่น · มีค่าสดของสถานีหลักแล้วไม่นับซ้ำ
   STN2155 บ้านไอปาโจ = SKN001 สะพานไอร์ปาโจ (ห่างราว 10 ม.) · STN1798 บ้านท่าเรือ = X.199 */
const EWS_SAME = {STN2155:'SKN001', STN1798:'X.199'};
const ewsUse = (rows, main) => { const have = new Set(main.filter(s => (s.cur ?? s.msl)!=null && isFresh(s.dt)).map(s => String(s.code||'').trim()));
  return rows.filter(s => !have.has(EWS_SAME[s.code])); };
// สถานะ EWS 1 เฝ้าระวัง · 2 เตรียมพร้อม · 3 วิกฤติ → alert ของ status() · 0 = null (ไม่มีตลิ่ง ไม่ถือว่ายืนยันว่าปกติ)
const ewsAlert = st => st >= 1 ? st + 1 : null;

const codeKey = c => String(c||'').replace(/\s+/g,'').toUpperCase();
/* รหัสเวลา: รับ Date หรือ "YYYY-MM-DD HH:mm" (เวลาไทย) */
const timeOf = dt => !dt ? NaN : dt instanceof Date ? +dt : +new Date(String(dt).replace(' ','T')+'+07:00');
const isFresh = (dt, now) => { const t = timeOf(dt); return !isNaN(t) && (now || Date.now()) - t <= CRIT.STALE_H*3600e3; };

/* โทรมาตร ชป. อยู่ทั้งใน telerid และ thaiwater (รหัสเดียวกัน) · ใช้ค่าจาก telerid ซึ่งใหม่กว่าและมีเส้นเฝ้าระวัง
   ตัดออกเฉพาะเมื่อ telerid มีค่าสด ถ้า telerid ล่มยังเหลือ thaiwater */
function withoutTele(tw, tele){
  const have = new Set(tele.filter(s => isFresh(s.dt)).map(s => codeKey(s.code)));
  return tw.filter(s => !have.has(codeKey(s.code)));
}

/* แหล่งระดับน้ำที่ไม่มีค่าสดเลย → หน้าเว็บต้องบอกว่า "ข้อมูลไม่ครบ" และห้ามสรุปว่าปกติ
   ดูจากค่าที่ใช้ได้จริง ไม่ใช่ว่าคำขอสำเร็จไหม จึงจับได้ทั้งโหลดไม่ได้และต้นทางค้าง
   ไม่นับ ปภ. (เจ้าของเว็บขอให้ส่วนโทรมาตร ปภ. ทำงานแบบเดิมทั้งหมด)
   อุทกวิทยา ชป. ซ้ำกับ thaiwater เกือบทุกสถานี นับว่าขาดเมื่อ thaiwater ไม่มีสถานีรหัส X. แทนให้ */
function missingSources({tw, tele, hyd}){
  const has = (a, f) => (a||[]).some(s => (s.cur ?? s.msl)!=null && isFresh(s.dt) && (!f || f(s)));
  const out = [];
  if(!has(tw)) out.push('สสน. (thaiwater)');
  if(!has(tele)) out.push('โทรมาตร ชป.');
  if(!has(hyd) && !has(tw, s => /^X\./.test(s.code||''))) out.push('อุทกวิทยา ชป.');
  return out;
}

/* ตัดสถานีซ้ำ (ชื่อเดียวกัน จังหวัดเดียวกัน จากคนละหน่วยงาน)
   เก็บตัวที่มีข้อมูลตลิ่ง/สถานะครบกว่า ไม่งั้นสถานีเดียวถูกนับสองครั้ง */
function dedupe(list){
  const seen = new Map();
  list.forEach(s => {
    const key = (s.prov||'') + '|' + String(s.name||'').replace(/\s+/g,'');
    // ให้คะแนนรหัสสถานีด้วย เพราะการ์ดสถานีหลักในหน้าแรกค้นด้วย tele_station_oldcode (X.73, X.119A)
    const score = (s.bank!=null?2:0) + (s.sit!=null?1:0) + (s.pct!=null?1:0) + (s.code?1:0);
    const prev = seen.get(key);
    if(!prev || score > prev.score) seen.set(key, {s, score});
  });
  return [...seen.values()].map(v => v.s);
}

/* ฝนสะสมสูงสุด 3 วันติดกัน จากอาเรย์ฝนรายวัน */
function maxRoll3(daily){
  const a = (daily||[]).map(v => +v || 0);
  if(!a.length) return 0;
  let mx = 0;
  for(let i=0;i<a.length;i++) mx = Math.max(mx, a[i] + (a[i+1]||0) + (a[i+2]||0));
  return mx;
}

const AMP_LV = [
  {k:'normal', label:'ต่ำ',      color:'var(--st-normal)'},
  {k:'watch',  label:'ปานกลาง', color:'var(--st-watch)'},
  {k:'warn',   label:'สูง',     color:'var(--st-warn)'},
  {k:'danger', label:'สูงมาก',  color:'var(--st-danger)'}
];

/* ความเสี่ยงน้ำท่วมรายอำเภอใน 7 วันข้างหน้า
 * ระดับตั้งต้นมาจากฝนพยากรณ์เท่านั้น (rainLv)
 * ดินอิ่มน้ำและสถานีน้ำมาก เป็นตัวยกระดับ ใช้ได้เมื่อมีฝนหนักจริงแล้วเท่านั้น
 * ยกเว้นสถานีที่ล้นตลิ่งอยู่จริงตอนนี้ ซึ่งเป็นเหตุการณ์ที่เกิดแล้ว ไม่ใช่การคาด
 */
function amphoeRisk(x){
  const rain1 = x.rain1max, rain3 = x.rain3max;
  if(rain1==null) return {lv:null, ...AMP_LV[0], label:'…', color:'var(--ink-3)', why:'ไม่มีข้อมูลฝนพยากรณ์', bar:0};
  const soil = x.soil || 0, stOver = x.stOver || 0, stHigh = x.stHigh || 0;

  let lv = (rain1 >= CRIT.RAIN1_VHEAVY || rain3 >= CRIT.RAIN3F_HIGH) ? 3
         : (rain1 >= CRIT.RAIN1_MID    || rain3 >= CRIT.RAIN3F_MID)  ? 2
         : (rain1 >= CRIT.RAIN1_HEAVY  || rain3 >= CRIT.RAIN3F_LOW)  ? 1 : 0;
  const rainLv = lv;
  const why = [];
  // บอกให้ตรงว่าอะไรเป็นตัวดันระดับ ฝนก้อนเดียวหนักมาก หรือฝนสะสมหลายวัน
  if(rain1 >= CRIT.RAIN1_VHEAVY)        why.push('ฝนหนักมาก');
  else if(rain3 >= CRIT.RAIN3F_HIGH)    why.push('ฝนสะสม 3 วันสูงมาก');
  else if(rain1 >= CRIT.RAIN1_HEAVY)    why.push('ฝนหนัก');
  else if(rain3 >= CRIT.RAIN3F_MID)     why.push('ฝนสะสม 3 วันสูง');
  else if(rain3 >= CRIT.RAIN3F_LOW)     why.push('ฝนสะสม 3 วันปานกลาง');
  else                                  why.push('ฝนไม่ถึงเกณฑ์หนัก');

  if(rainLv >= 1 && soil >= CRIT.SOIL_WET){ lv++; why.push('ดินอิ่มน้ำ'); }
  if(rainLv >= 1 && stHigh >= 2){ lv++; why.push('หลายสถานีน้ำใกล้ตลิ่ง'); }
  if(stHigh >= 1 && lv < 1){ lv = 1; why.push('มีสถานีน้ำใกล้ตลิ่ง'); }
  if(stOver >= 1 && lv < 2){ lv = 2; why.push('มีสถานีล้นตลิ่งแล้ว'); }
  else if(stOver >= 1) why.push('มีสถานีล้นตลิ่งแล้ว');
  lv = Math.min(3, lv);

  const barRain = Math.max(rain1 / CRIT.RAIN1_VHEAVY, rain3 / CRIT.RAIN3F_HIGH);
  const bar = Math.round(Math.min(1, Math.max(barRain, lv/3)) * 100);
  return {lv, ...AMP_LV[lv], why: why.join(' · '), bar};
}

window.FloodCriteria = {provName, flashFloodRows, CRIT, rainClass, tmdRainClass, validBank, fillPct, stationLevel, status, watchLine, isFresh, codeKey, withoutTele, missingSources, ewsUse, ewsAlert, dedupe, maxRoll3, amphoeRisk, AMP_LV};
})();
