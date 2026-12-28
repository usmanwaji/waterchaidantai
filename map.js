
'use strict';
const API = 'https://api-v3.thaiwater.net/api/v1/thaiwater30';
/* เว็บนี้โฟกัสจังหวัดนราธิวาสอย่างเดียว · จำกัดที่นี่ที่เดียว แล้วชั้นข้อมูลอื่น
   (ระดับน้ำ/ฝน/โทรมาตร/จุดเสี่ยง/เส้นขอบ) จะกรองตามผ่าน PROVINCES และ PROV_SET เอง */
const PROVINCES = [
  {code:'96', name:'นราธิวาส'}
];
const PROV_SET = new Set(PROVINCES.map(p=>p.name));
const BBOX = {latMin:5.60, latMax:6.85, lonMin:101.25, lonMax:102.20};   // กรอบจังหวัดนราธิวาส
const inBbox = (lat,lon)=> lat!=null && lon!=null && lat>=BBOX.latMin && lat<=BBOX.latMax && lon>=BBOX.lonMin && lon<=BBOX.lonMax;

/* ================= รอบรีเฟรช + ตามทันเมื่อกลับมาที่แอป =================
   มือถือหยุดตัวตั้งเวลาทั้งหมดระหว่างแอปอยู่พื้นหลัง และแตะไอคอน PWA = เปิดหน้าเดิมที่ค้างไว้ ไม่โหลดใหม่
   → กลับมาแล้ว (visibilitychange ท้ายส่วนโทรมาตร ชป.) ตัวโหลดไหนไม่ได้รันมานานเกิน min(รอบของมัน, RESUME_STALE_MS)
   สั่งรันทันที ให้สดเท่าเปิด URL ใหม่ · ตัวตั้งเวลาข้ามรอบที่เพิ่งรันไป (กันยิงซ้ำตอนรอบที่ค้างไว้ยิงตามมา) */
const RESUME_STALE_MS = 5*60*1000;
const refreshers = [];
function every(ms, fn){
  const r = {ms, last: Date.now(), run(){ r.last = Date.now(); return fn(); }};
  refreshers.push(r);
  setInterval(()=>{ if(Date.now() - r.last >= ms - 5000) r.run(); }, ms);
}
function catchUp(){
  const now = Date.now();
  refreshers.forEach(r=>{ if(now - r.last >= Math.min(r.ms, RESUME_STALE_MS)) r.run(); });
}

/* ================= ภาษา (TH / EN / MS) ================= */
const STR = {
th:{
  title:'One Map ระดับน้ำชายแดนใต้', sub:'รวมทุกหน่วยงานในแผนที่เดียว',
  refresh:'รีเฟรช', loading:'กำลังโหลดข้อมูล…', updated:'อัปเดตล่าสุด', partial:'บางแหล่งข้อมูลโหลดไม่สำเร็จ',
  search:'ค้นหาสถานี / แม่น้ำ / อำเภอ…', all:'ทั้งหมด', listEmpty:'ไม่พบสถานีตามเงื่อนไข',
  lyWL:'ระดับน้ำ', lyRain:'💧 ฝน 24 ชม.', lyDam:'เขื่อน', lySea:'น้ำทะเล', lyCctv:'CCTV', lyTele:'▲ โทรมาตร ชป.', lyRisk:'จุดเสี่ยงฉับพลัน', lyZone:'โซนลุ่มน้ำรายอำเภอ',
  lyEws:'◆ เตือนภัย ทน.', ewsSrc:'กรมทรัพยากรน้ำ (ระบบเตือนภัยล่วงหน้า)', ewsLv:'ระดับน้ำ (ม.)', ewsAvg:'เฉลี่ยวันนี้ (ม.)', ewsDiff:'เทียบค่าเฉลี่ย', ewsRain15:'ฝน 15 นาที (มม.)', ewsRain12:'ฝนสะสม 12 ชม. (มม.)',
  ewsSt0:'ปกติ', ewsSt1:'เฝ้าระวัง', ewsSt2:'เตรียมพร้อม', ewsSt3:'วิกฤติ', ewsBy:'เตือนจาก', ewsVill:'หมู่บ้านในพื้นที่เตือนภัย', ewsOld:'ค่าเก่า', ewsView:'เปิดระบบเตือนภัย ทน. ↗',
  ewsNote:'ระดับน้ำวัดจากศูนย์เสาวัดของสถานี (ไม่ใช่ ม.รทก.) · ระบบนี้ไม่มีระดับตลิ่ง สีหมุดตามสถานะเตือนภัยของ ทน.',
  lyJps:'■ ฝั่งมาเลเซีย (ลุ่มโก-ลก)', jpsSrc:'กรมชลประทานและการระบายน้ำมาเลเซีย (JPS) · รัฐกลันตัน', jpsLv:'ระดับน้ำ (ม. ตามหมุดของ JPS)',
  jpsNormal:'ระดับปกติ (Normal)', jpsAlert:'เฝ้าระวัง (Waspada)', jpsWarning:'เตือนภัย (Amaran)', jpsDanger:'อันตราย (Bahaya)', jpsToDanger:'ต่ำกว่าระดับอันตราย',
  jpsSt_Normal:'ปกติ', jpsSt_Alert:'เฝ้าระวัง', jpsSt_Warning:'เตือนภัย', jpsSt_Danger:'อันตราย',
  jpsRain:'ฝนสะสมวันนี้ (มม.)', jpsRainNote:'นับตั้งแต่ 00:00 น. เวลามาเลเซีย (23:00 น. เวลาไทยของเมื่อวาน)', jpsRainAt:'เวลาวัดฝน',
  jpsRainOnly:'สถานีวัดฝน', jpsNoRain:'ไม่มีค่าฝนล่าสุด', jpsOld:'ค่าเก่ากว่า 3 ชม.', jpsView:'เปิด Public Infobanjir (JPS) ↗',
  jpsNote:'ระดับน้ำวัดเทียบหมุดของ JPS ไม่ใช่ ม.รทก. ไทย จึงเทียบตัวเลขกับสถานีฝั่งไทยตรง ๆ ไม่ได้ ดูสถานะเทียบเกณฑ์ของสถานีเอง',
  jpsGraph:'ระดับน้ำ 3 วันย้อนหลัง (เส้นประ = ระดับเฝ้าระวัง · อันตราย)', legJps:'■ ฝั่งมาเลเซีย (JPS) ตามเกณฑ์ของสถานี',
  teleSrc:'กรมชลประทาน', teleProj:'โครงการชลประทาน', teleView:'เปิดระบบโทรมาตร ชป. ↗', hydView:'เปิดระบบอุทกวิทยา ชป. ↗',
  extDdpm:'CCTV ปภ. ↗', extTelerid:'▲ โทรมาตร ชป. ↗',
  lyDdpm:'CCTV ปภ.', lyMuni:'CCTV เทศบาล', ddpmSrc:'ระบบเฝ้าระวังภัยพิบัติ ปภ.', ddpmCoord:'พิกัด (ละติจูด, ลองจิจูด)',
  ddpmWL:'ระดับน้ำปัจจุบัน (ม.)', ddpmTel:'โทรศัพท์',
  ddpmOpen:'ดูข้อมูลต้นทาง cctv.disaster.go.th', ddpmNewTabLbl:'เปิดแท็บใหม่ ↗',
  ddpmModalTitle:'ระบบเฝ้าระวังภัยพิบัติ ปภ. (cctv.disaster.go.th)',
  ddpmNoteTxt:'หากหน้าต่างด้านบนว่างเปล่า แสดงว่าเว็บ ปภ. ไม่อนุญาตให้ฝังหน้า · กด "เปิดแท็บใหม่" แทน',
  report:'คัดลอกรายงานสถานการณ์', copied:'คัดลอกรายงานแล้ว · วางใน LINE/เอกสารได้เลย',
  wl_overflow:'ล้นตลิ่ง', wl_near:'ใกล้ล้นตลิ่ง', wl_watch:'เฝ้าระวัง', wl_high:'น้ำมาก', wl_normal:'ปกติ', wl_low:'น้ำน้อย', wl_critlow:'น้อยวิกฤต', wl_unknown:'ไม่มีข้อมูล',
  rain_none:'ไม่มีฝน', rain_light:'ฝนเล็กน้อย', rain_mod:'ฝนปานกลาง', rain_heavy:'ฝนหนัก', rain_vheavy:'ฝนหนักมาก',
  dam_over:'เกินความจุ', dam_watch:'น้ำมาก เฝ้าระวัง', dam_much:'น้ำมาก', dam_normal:'ปกติ', dam_low:'น้ำน้อย', nodata:'ไม่มีข้อมูล',
  lv:'ระดับน้ำ (ม.รทก.)', bank:'ระดับตลิ่ง (ม.รทก.)', diffbank:'ห่างจากตลิ่ง (ม.)', flow:'อัตราการไหล (ม³/วิ)', time:'เวลาวัด',
  up:'▲ เพิ่มขึ้น', down:'▼ ลดลง', steady:'▬ ทรงตัว', stale:'ข้อมูลเก่ากว่า 6 ชม.',
  wl_nodata:'ไม่มีข้อมูลปัจจุบัน',
  lyRadar:'เรดาร์ฝน', radarPlay:'เล่น/หยุดภาพย้อนหลัง', radarNow:'ล่าสุด',
  radarLoading:'กำลังโหลดเรดาร์…', radarFail:'โหลดเรดาร์ไม่สำเร็จ',
  onwrCap:'ข้อมูลเรดาร์ สทนช. · clpp-radar.onwr.go.th', lyOnwrRadar:'เรดาร์ TMD + คาดการณ์ 3 ชม.', lyOnwrAccum:'คาดการณ์ฝนสะสม 3 ชม. ล่วงหน้า',
  lyOnwrRain:'ฝนสถานีรายชั่วโมง', lyOnwrSites:'สถานีเรดาร์', lyOnwrLabels:'ป้าย',
  sgDist:'อำเภอ', sgSub:'ตำบล', sgDots:'จุด', sgHeat:'Heat', sgW1:'1 ชม.', sgW24:'24 ชม.',
  onwrObs:'ตรวจวัด', onwrFc:'คาดการณ์', onwrBase:'เวลาฐาน', onwrStale:'ข้อมูลเก่า', onwrMin:'นาที', onwrMm:'มม.', onwrKm:'กม.',
  onwrLoading:'กำลังโหลดข้อมูล สทนช.…', onwrFail:'โหลดข้อมูล สทนช. ไม่สำเร็จ (ตรวจสอบ onwr-proxy)', onwrUseLongdo:'เรดาร์ สทนช. ใช้ไม่ได้ขณะนี้ — สลับไปใช้ "เรดาร์ฝน" ของ Longdo แทน', onwrNoNowcast:'รอบนี้ยังไม่มีข้อมูลคาดการณ์',
  onwrAccMax:'ฝนสะสม 3 ชม. ล่วงหน้า สูงสุด', onwrAccMean:'เฉลี่ยทั้งพื้นที่', onwrPeak:'ความแรงสูงสุด (มม./ชม.)', onwrRaining:'ฝนกำลังตกอยู่แล้ว',
  onwrOnset:'คาดว่าเริ่มตกในอีก', onwrNoRadar:'ไม่มีข้อมูลเรดาร์ในพื้นที่นี้', onwrCov:'เรดาร์ครอบคลุมเพียง',
  onwrRainNow:'ฝน 1 ชม. ล่าสุด', onwrRain12:'12 ชม.', onwrRain24:'24 ชม.', onwrLastObs:'ตรวจวัดล่าสุด', onwrHist:'รายชั่วโมง 6 ชม. ล่าสุด (มม.)',
  onwrDerived:'ค่าประมาณ', onwrAgency:'หน่วยงาน',
  onwrSiteType:'ชนิดเรดาร์', onwrSiteRadius:'รัศมีตรวจวัด', onwrSiteSrc:'กรมอุตุนิยมวิทยา ผ่าน สทนช.',
  legOnwrRadar:'เรดาร์ TMD (มม./ชม.)', legOnwrAccum:'ฝนสะสม 3 ชม. ล่วงหน้า (มม.)', legOnwrRain1:'ฝนสถานี 1 ชม. (มม.)', legOnwrRain24:'ฝนสถานี 24 ชม. (มม.)',
  legOnwrSites:'◎ สถานีเรดาร์ · เส้นประ = รัศมี 240 กม.',
  legZone:'โซนลุ่มน้ำรายอำเภอ',
  gcap:'ระดับน้ำ 3 วันย้อนหลัง (เส้นประแดง = ตลิ่ง)', gload:'กำลังโหลดกราฟ…', gfail:'ไม่สามารถโหลดกราฟได้', gnone:'ไม่มีข้อมูลกราฟ',
  dwrView:'เปิดระบบโทรมาตร กรมทรัพยากรน้ำ ↗', dwrWarn:'ระดับเฝ้าระวัง (ม.รทก.)', dwrCrit:'ระดับวิกฤต (ม.รทก.)', dwrCam:'ภาพกล้องล่าสุด',
  full:'ดูข้อมูลเต็มที่ thaiwater.net ↗', damfull:'ดูข้อมูลเขื่อนทั้งหมด ↗', seafull:'ดูระดับน้ำชายฝั่งเต็ม ↗',
  rain24:'ฝนสะสม 24 ชม.', storage:'ปริมาณน้ำ (ล้าน ม³)', inflow:'น้ำไหลเข้า (ล้าน ม³/วัน)', outflow:'ระบายออก (ล้าน ม³/วัน)', damlv:'ระดับน้ำ (ม.รทก.)', damdate:'วันที่ข้อมูล', pctcap:'% รนก.',
  seawarn:'แจ้งเตือนคลื่นซัดฝั่ง', seanormal:'สถานการณ์ปกติ', seamon:'ระดับเฝ้าระวัง (ม.)', seamodel:'ข้อมูลแบบจำลอง', seasrc:'แบบจำลองคลื่นซัดฝั่ง สสน.',
  cctvView:'เปิดดูภาพสด ↗', cctvNote:'กล้องเพิ่มเติม:', cctvDdpm:'CCTV ปภ.', cctvRid:'โทรมาตร ชป.',
  riskTitle:'จุดเสี่ยงน้ำท่วมฉับพลัน 24 ชม.', riskRain:'ฝนสะสม (มม.)', riskSrc:'ที่มา: สสน. (HII)',
  bannerFF:'<b>เฝ้าระวังน้ำท่วมฉับพลัน 24 ชม. ข้างหน้า:</b>', andMore:'และอื่น ๆ',
  legBtn:'สัญลักษณ์', legWL:'ระดับน้ำ (% ความจุลำน้ำ)', legRain:'💧 ฝนสะสม 24 ชม. (มม.) · สสน.', legOther:'เขื่อน · 🌊 น้ำทะเล · 📷 CCTV · ▲ โทรมาตร · ◆ เตือนภัย ทน. · ■ มาเลเซีย · ⚠ จุดเสี่ยง',
  legR1:'เล็กน้อย ≤10 มม.', legR2:'ปานกลาง 10-35 มม.', legR3:'หนัก 35-90 มม.', legR4:'หนักมาก >90 มม.',
  rainStnCount:'สถานีวัดฝน', rainFull:'ดูข้อมูลฝนเต็มที่ thaiwater.net ↗',
  src:'แหล่งข้อมูล:', note:'อยู่ระหว่างการทดลองปรับปรุง หากมีข้อเสนอ/แก้ไข ติดต่อผู้พัฒนา <a href="mailto:naraflood@gmail.com">naraflood@gmail.com</a>',
  rpTitle:'รายงานสถานการณ์น้ำ จังหวัดนราธิวาส', rpStations:'สถานี', rpCrit:'สถานีเฝ้าระวังเร่งด่วน:', rpNoCrit:'ไม่มีสถานีล้นตลิ่ง/น้ำมาก', rpRainMax:'ฝนสะสม 24 ชม. สูงสุด:', rpDam:'เขื่อน/อ่างเก็บน้ำ:', rpRisk:'พื้นที่เสี่ยงน้ำท่วมฉับพลัน:', rpSrc:'ที่มา: thaiwater.net (สสน.) / HII',
  prov:{'สตูล':'สตูล','สงขลา':'สงขลา','ปัตตานี':'ปัตตานี','ยะลา':'ยะลา','นราธิวาส':'นราธิวาส'},
  help:'วิธีใช้', helpTitle:'วิธีใช้งานแผนที่',
  helpBody:`
  <h4>สัญลักษณ์บนแผนที่</h4>
  ⚫ วงกลม = สถานีวัดระดับน้ำ สีตาม % ความจุลำน้ำ (เขียว ปกติ · เหลือง/น้ำตาล น้ำน้อย · น้ำเงิน น้ำมาก · <b style="color:#ea580c">ส้ม = ใกล้ล้นตลิ่ง (ถึง 90%)</b> · <b style="color:var(--st-danger)">แดงกะพริบ = ล้นตลิ่ง</b>)<br>
  💧 หยดน้ำ = สถานีวัดฝน สสน. ฝนสะสม 24 ชม. (ปิดไว้ก่อน ติ๊ก "ฝน 24 ชม." เพื่อแสดง) ·🔻 เขื่อน/อ่างเก็บน้ำ · 🌊 น้ำทะเลชายฝั่ง · 📷 กล้อง CCTV · ▲ สถานีโทรมาตรกรมชลฯ · ■ สถานีฝั่งมาเลเซียในลุ่มน้ำโก-ลก (JPS กลันตัน สีตามเกณฑ์ของสถานี · 💧 = ฝนสะสมวันนี้) · ⚠ จุดเสี่ยงน้ำท่วมฉับพลัน (จากโมเดล สสน.)
  <h4>การใช้งาน</h4>
  • คลิกจุดใดก็ได้เพื่อดูรายละเอียด + กราฟระดับน้ำ 3 วันย้อนหลัง (เส้นประแดง = ระดับตลิ่ง)<br>
  • ปุ่มจังหวัดด้านซ้าย = ซูมและกรองรายจังหวัด · ช่องค้นหา = หาสถานี/แม่น้ำ/อำเภอ<br>
  • กดการ์ดสีสรุปด้านบน = กรองเฉพาะสถานะนั้น (กดซ้ำเพื่อยกเลิก)<br>
  • ติ๊ก ☑ เปิด/ปิดชั้นข้อมูลแต่ละประเภทได้<br>
  • ปุ่ม ◀ ข้างแผงรายการ = ซ่อน/แสดงแผง เพื่อดูแผนที่เต็มจอ
  <h4>เครื่องมือสำหรับเจ้าหน้าที่</h4>
  • 📋 คัดลอกรายงานสถานการณ์ = สรุปสถานีวิกฤต/ฝน/เขื่อน พร้อมวางส่ง LINE หรือรายงาน<br>
  • ⏱ ป้ายเหลืองในรายการ = สถานีส่งข้อมูลเก่ากว่า 6 ชม. ใช้วิจารณญาณก่อนอ้างอิง<br>
  • ข้อมูลรีเฟรชอัตโนมัติทุก 10 นาที หรือกดปุ่มรีเฟรชมุมขวาบน
  <h4>แหล่งข้อมูล</h4>
  รวบรวมจาก API สาธารณะ: สสน. (thaiwater.net · สำรองผ่าน Longdo Water) · กรมชลประทาน · HII · JPS มาเลเซีย (Public Infobanjir) · ลิงก์ CCTV ปภ. และโทรมาตรกรมชลฯ ในหมุดกล้อง`
}};
const t = k => STR.th[k] ?? k;
const tProv = p => STR.th.prov[p] || p;
const locale = () => 'th-TH';

/* ================= เกณฑ์สถานะ (ตัวเลขเกณฑ์อยู่ใน js/criteria.js ใช้ร่วมกับหน้าแรก) ================= */
const FC = window.FloodCriteria;
/* near = ระดับน้ำถึง 90% ของความจุลำน้ำ (ใกล้ล้นตลิ่ง) ใช้สีส้มสด #ea580c ให้ต่างจากแดงล้นตลิ่งชัด ๆ
   น้อยวิกฤตเดิมใช้ส้มเดียวกัน จึงย้ายไปเป็นสีน้ำตาลเข้ม ไม่ให้สับสนกันบนแผนที่ */
const WL_CLASSES = {
  overflow:{color:'var(--st-danger)', order:0},
  near:    {color:'#ea580c', order:1},
  watch:   {color:'#a21caf', order:2},            // ม่วง · เหลืองเป็นของ "น้ำน้อย" อยู่เดิม
  high:    {color:'var(--data)', order:3},
  normal:  {color:'var(--st-normal)', order:4},
  low:     {color:'var(--st-watch)', order:5},
  critlow: {color:'#78350f', order:6},
  unknown: {color:'var(--ink-3)', order:7}
};
/* ช่วง % ที่แสดงในคำอธิบายสัญลักษณ์ */
const WL_RANGE = {overflow:'>100%', near:'90–100%', watch:'≥85% หรือถึงเส้นเฝ้าระวัง', high:'≥70%'};
const WL_URGENT = new Set(['overflow','near','watch','high']);   // ≥70% หรือถึงเส้นเฝ้าระวัง
const wlLabel = cls => t('wl_'+cls);
/* ป้ายสถานะสำหรับสถานีที่ข้อมูลเก่ากว่า 6 ชม. (FC.CRIT.STALE_H เท่ากับหน้าแรก)
   เดิมยังโชว์ "ล้นตลิ่ง 144%" สีแดงจากค่าที่วัดไว้เมื่อหลายวันก่อน ซึ่งอ่านแล้วเข้าใจผิดว่า
   กำลังท่วมอยู่ตอนนี้ ทั้งที่สถานีหยุดส่งข้อมูลไปแล้ว · เปลี่ยนเป็นสีเทา "ไม่มีข้อมูลปัจจุบัน"
   และไม่แสดงเปอร์เซ็นต์ เพราะค่านั้นไม่สะท้อนสถานการณ์จริง ณ ตอนนี้ */
/* หมวดที่ใช้นับ/กรองในแถบสรุป: เฉพาะสถานีที่หยุดส่งข้อมูลเกิน 6 ชม. เท่านั้นที่นับเป็น
   "ไม่มีข้อมูลปัจจุบัน" เพื่อไม่ให้ค่าที่ค้างอยู่ไปโป่งการ์ดล้นตลิ่ง/น้ำมาก
   หมายเหตุ: สถานีคลาส unknown ไม่ใช่พวกเดียวกัน · ส่วนใหญ่ส่งข้อมูลปกติ เพียงแต่ไม่มี
   ระดับตลิ่งอ้างอิงจึงคำนวณเปอร์เซ็นต์ไม่ได้ จึงคงพฤติกรรมเดิมไว้ (ไม่นับในการ์ด) */
const wlBucket = s => isStale(s.dt, s.src) ? 'nodata' : s.cls;
const wlBadge = (s, dec=1, sep=' · ') => isStale(s.dt, s.src)
  ? { color: WL_CLASSES.unknown.color, text: t('wl_nodata') }
  : { color: WL_CLASSES[s.cls].color,
      text: wlLabel(s.cls) + (s.pct!=null ? `${sep}${fmt(dec || s.src==='ddpm' ? s.pct : Math.floor(s.pct),dec)}%` : '') };
/* สถานะจาก FC.status (js/criteria.js) ชุดเดียวกับหน้าแรก · ต่ำกว่าเฝ้าระวังแบ่งย่อยตาม % ต่อ (น้ำมาก/ปกติ/น้ำน้อย) */
function statusClass(o){
  const v = FC.status(o);
  if(v==='over') return 'overflow';
  if(v==='near' || v==='watch') return v;
  if(v==='na' || v==='unknown') return 'unknown';
  return o.pct==null ? 'normal' : o.pct >= 70 ? 'high' : wlClass(o.pct);
}
function wlClass(pct){
  if(pct==null || isNaN(pct)) return 'unknown';
  if(pct>100) return 'overflow';
  if(pct>=90) return 'near';
  if(pct>=70) return 'high';
  if(pct>=30) return 'normal';
  if(pct>=10) return 'low';
  return 'critlow';
}
function rainInfo(mm){
  if(mm==null || isNaN(mm) || mm<=0) return {label:t('rain_none'), color:'var(--ink-3)'};
  if(mm<=10)  return {label:t('rain_light'), color:'var(--st-normal)'};
  if(mm<=35)  return {label:t('rain_mod'), color:'var(--data)'};
  if(mm<=90)  return {label:t('rain_heavy'), color:'var(--st-warn)'};
  return {label:t('rain_vheavy'), color:'var(--st-danger)'};
}
/* เกณฑ์สีฝน 24 ชม. แบบเดียวกับแผนที่ฝนของ thaiwater.net (สสน.) · 7 ช่วงสี 4 กลุ่ม
   ฝนเล็กน้อย >0-10 · ฝนปานกลาง >10-35 · ฝนหนัก >35-90 · ฝนหนักมาก >90 มม. */
const RAIN_BANDS = [
  {max:10,       range:'>0-10',  color:'#a9d3fe', grp:'rain_light'},
  {max:20,       range:'>10-20', color:'#a9ebb5', grp:'rain_mod'},
  {max:35,       range:'>20-35', color:'#7cc53b', grp:'rain_mod'},
  {max:50,       range:'>35-50', color:'#efd447', grp:'rain_heavy'},
  {max:70,       range:'>50-70', color:'#ef8f36', grp:'rain_heavy'},
  {max:90,       range:'>70-90', color:'#bd6a26', grp:'rain_heavy'},
  {max:Infinity, range:'>90',    color:'#da352f', grp:'rain_vheavy'}
];
const rainBand = mm => (mm==null || isNaN(mm) || mm<=0) ? null : RAIN_BANDS.find(b => mm<=b.max);
/* หมุดรูปหยดน้ำ (ปลายแหลมชี้ขึ้น) จุดพิกัดอยู่กลางส่วนโค้งด้านล่าง */
function dropIcon(color, size, blink, label){
  const w = Math.round(size*0.78);
  return L.divIcon({
    className:'',
    html:`<div class="mk-drop"><svg class="${blink?'blink':''}" width="${w}" height="${size}" viewBox="0 0 18 24" aria-hidden="true"><path d="M9 1.2C9 1.2 2 9.6 2 14.8a7 7 0 0 0 14 0C16 9.6 9 1.2 9 1.2z" fill="${color}" stroke="#fff" stroke-width="1.6"/></svg>${label!=null?`<span class="drop-val">${label}</span>`:''}</div>`,
    iconSize:[w,size], iconAnchor:[w/2, Math.round(size*0.62)], popupAnchor:[0, -Math.round(size*0.55)]
  });
}
function damInfo(pct){
  if(pct==null || isNaN(pct)) return {label:t('nodata'), color:'var(--ink-3)'};
  if(pct>=100) return {label:t('dam_over'), color:'var(--st-danger)'};
  if(pct>=80)  return {label:t('dam_watch'), color:'var(--st-warn)'};
  if(pct>=50)  return {label:t('dam_much'), color:'var(--data)'};
  if(pct>=30)  return {label:t('dam_normal'), color:'var(--st-normal)'};
  return {label:t('dam_low'), color:'var(--st-watch)'};
}

const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
const esc = s => String(s??'').replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const thName = o => (o && typeof o==='object') ? (o.th || o.en || '') : (o || '');
const fmt = (v,d=2) => v==null ? '…' : v.toLocaleString(locale(),{minimumFractionDigits:d,maximumFractionDigits:d});
function isStale(dtStr, src){          // dt รูปแบบ "2026-07-03 18:30" (เวลาไทย)
  if(!dtStr) return false;
  const d = new Date(dtStr.replace(' ','T')+'+07:00');
  return !isNaN(d) && (Date.now()-d.getTime()) > (src==='ddpm' ? 24 : FC.CRIT.STALE_H)*3600*1000;   // ปภ. คงเกณฑ์เดิม 24 ชม.
}

async function fetchJSON(url, timeout=25000){
  if(ThaiWater.is(url)) return ThaiWater.get(url, timeout);   // แคชร่วมทุกหน้า + พักเมื่อเจอ 429 (js/thaiwater.js)
  const ctrl = new AbortController();
  const tm = setTimeout(()=>ctrl.abort(), timeout);
  try{
    const r = await fetch(url, {signal:ctrl.signal, headers:{'Accept':'application/json'}});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  } finally { clearTimeout(tm); }
}

/* ================= แผนที่ ================= */
const map = L.map('map', {zoomControl:false}).setView([6.20, 101.75], 10);
L.control.zoom({position:'topright'}).addTo(map);
L.control.scale({imperial:false, position:'bottomleft'}).addTo(map);
map.createPane('bnd'); map.getPane('bnd').style.zIndex = 350;   // ขอบจังหวัดอยู่ใต้ marker
const baseOSM = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom:18, attribution:'© OpenStreetMap | สสน./สทนช./ชป./HII'
}).addTo(map);
const baseSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom:18, attribution:'© Esri | สสน./สทนช./ชป./HII'
});
L.control.layers({'แผนที่ถนน / Road':baseOSM,'ดาวเทียม / Satellite':baseSat}, null, {position:'topright'}).addTo(map);

/* มือถือ: ของที่ลอยบนแผนที่บัง popup (ภาพกล้อง ปภ. + กราฟ) จนอ่านไม่ได้
   · ตัดคำนำ "🇺🇦 Leaflet |" ออกจากแถบเครดิตให้สั้นลง (ไม่ใช่เงื่อนไขสัญญาอนุญาต) เครดิต OSM/หน่วยงานยังอยู่ครบ
   · autoPan ให้ popup หลบคอลัมน์ปุ่ม ☰ ⚠ 📷 ด้านซ้าย และไม่ลงไปทับแถบเครดิตด้านล่าง
   · --map-h ให้ CSS จำกัดความสูง popup ไม่เกินแผนที่ (เนื้อหาที่เหลือเลื่อนดูในกรอบ)
   · pp-open: ระหว่างเปิด popup ซ่อนคำอธิบายสัญลักษณ์/ปุ่มซูม/ชั้นแผนที่/มาตราส่วน (กฎอยู่ใน map.html) */
if(matchMedia('(max-width:768px)').matches){
  map.attributionControl.setPrefix(false);
  L.Popup.mergeOptions({autoPanPaddingTopLeft:[56,8], autoPanPaddingBottomRight:[6,22]});
}
const setMapH = () => map.getContainer().style.setProperty('--map-h', map.getSize().y+'px');
setMapH(); map.on('resize', setMapH);
map.on('popupopen', () => map.getContainer().classList.add('pp-open'));
map.on('popupclose', () => map.getContainer().classList.remove('pp-open'));

// ค่า default: เปิดทุกชั้น ยกเว้น "ฝน 24 ชม." (สถานีวัดฝน สสน.) ที่ปิดไว้ก่อน ผู้ใช้กดติ๊กเพื่อแสดงเอง
// ข้อมูลฝนยังโหลดตามปกติ (ใช้ในรายงานสถานการณ์) แค่ยังไม่วางบนแผนที่ · เปิด/ปิดแล้วสร้างคำอธิบายสัญลักษณ์ใหม่
const gWL=L.layerGroup().addTo(map), gRain=L.layerGroup(),
      gDam=L.layerGroup().addTo(map), gSea=L.layerGroup().addTo(map),
      gCctv=L.layerGroup().addTo(map), gDdpm=L.layerGroup().addTo(map), gTele=L.layerGroup().addTo(map),
      gEws=L.layerGroup().addTo(map),
      gJps=L.layerGroup().addTo(map),   // JPS มาเลเซีย ลุ่มน้ำโก-ลก (ระดับน้ำ + ฝนสะสม)
      gRisk=L.layerGroup().addTo(map), gBnd=L.layerGroup().addTo(map),
      gMuni=L.layerGroup().addTo(map);   // CCTV เทศบาล (เทศบาลอนุญาตให้เผยแพร่แล้ว 2026-11-23)
gRain.on('add remove', () => buildLegend());
gJps.on('add remove', () => buildLegend());
[['lyWL',gWL],['lyRain',gRain],['lyDam',gDam],['lySea',gSea],['lyCctv',gCctv],['lyDdpm',gDdpm],['lyMuni',gMuni],['lyTele',gTele],['lyEws',gEws],['lyJps',gJps],['lyRisk',gRisk]].forEach(([id,g])=>{
  const cb = document.getElementById(id);
  cb.checked = map.hasLayer(g);                       // สถานะติ๊กตรงกับแผนที่เสมอ
  cb.onchange = e => e.target.checked ? map.addLayer(g) : map.removeLayer(g);
});

/* ================= เรดาร์ฝน (Longdo Weather) =================
 * ชั้นภาพเรดาร์ฝนแบบ XYZ tile จาก Longdo · ใช้ API key ของโครงการเอง
 * รายการเฟรมย้อนหลังมาจาก /rain/api/v1/layer/list (ปกติ ~13 เฟรม ห่างกัน 15 นาที)
 * วางไว้ใต้เส้นขอบจังหวัดและหมุดสถานี เพื่อไม่ให้บังข้อมูลระดับน้ำ
 */
const LONGDO_KEY = '76bd11ab739d4cc6bff6cba182ba11fc';
map.createPane('radar'); map.getPane('radar').style.zIndex = 250;

let radarFrames = [], radarIdx = -1, radarLayer = null, radarTimer = null;

const radarTileUrl = path => `https://weather.longdo.com${path}/{z}/{x}/{y}.png?key=${LONGDO_KEY}`;
const radarFrameLabel = ts => new Date(ts*1000)
  .toLocaleTimeString(locale(), {hour:'2-digit', minute:'2-digit'});

async function loadRadarFrames(){
  try{
    const j = await fetchJSON(`https://weather.longdo.com/rain/api/v1/layer/list?key=${LONGDO_KEY}`, 15000);
    radarFrames = (j?.radar?.past || []).filter(f=>f.path);
    if(radarFrames.length) radarIdx = radarFrames.length-1;   // เริ่มที่เฟรมล่าสุด
    return true;
  }catch(e){ radarFrames=[]; radarIdx=-1; return false; }
}

function showRadarFrame(i){
  if(!radarFrames.length) return;
  radarIdx = (i + radarFrames.length) % radarFrames.length;
  const url = radarTileUrl(radarFrames[radarIdx].path);
  if(radarLayer) radarLayer.setUrl(url);
  else{
    radarLayer = L.tileLayer(url, {
      pane:'radar', opacity:.7, maxZoom:18,
      attribution:'เรดาร์ฝน © <a href="https://weather.longdo.com" target="_blank">Longdo</a>'
    }).addTo(map);
  }
  renderRadarBar();
}

function radarStop(){ if(radarTimer){ clearInterval(radarTimer); radarTimer=null; } renderRadarBar(); }
function radarPlay(){
  if(radarTimer || radarFrames.length<2) return;
  radarTimer = setInterval(()=>{
    // ค้างเฟรมสุดท้ายไว้ครู่หนึ่งก่อนวนกลับ จะได้เห็นภาพล่าสุดชัด ๆ
    showRadarFrame(radarIdx>=radarFrames.length-1 ? 0 : radarIdx+1);
  }, 700);
  renderRadarBar();
}
function radarToggledPlay(){ radarTimer ? radarStop() : radarPlay(); }

function renderRadarBar(){
  const bar = document.getElementById('radarBar');
  if(!bar) return;
  const on = !!radarLayer && map.hasLayer(radarLayer);
  if(!on){ bar.innerHTML=''; return; }
  if(!radarFrames.length){ bar.innerHTML = `<div class="rdrow"><span class="rdinfo">${t('radarFail')}</span></div>`; return; }
  const f = radarFrames[radarIdx];
  const isLast = radarIdx === radarFrames.length-1;
  bar.innerHTML = `<div class="rdrow">
    <button class="rdbtn" onclick="radarToggledPlay()" title="${t('radarPlay')}">${radarTimer?'⏸':'▶'}</button>
    <input class="rdslider" type="range" min="0" max="${radarFrames.length-1}" value="${radarIdx}"
           oninput="radarStop();showRadarFrame(+this.value)">
    <span class="rdtime ${isLast?'now':''}">${radarFrameLabel(f.time)}${isLast?' • '+t('radarNow'):''}</span>
  </div>`;
}
/* ดึงรายการเฟรมใหม่เป็นระยะ เพื่อให้ภาพ "ล่าสุด" ตามจริงเสมอ (เรดาร์ออกภาพทุก ~15 นาที)
   ทำเฉพาะตอนเปิดชั้นเรดาร์อยู่ และไม่แตะเฟรมถ้าผู้ใช้กำลังเล่นภาพย้อนหลังค้างไว้ */
every(5*60*1000, async ()=>{
  if(!radarLayer || !map.hasLayer(radarLayer) || radarTimer) return;
  const wasLatest = radarIdx === radarFrames.length-1;
  if(await loadRadarFrames() && wasLatest) showRadarFrame(radarFrames.length-1);
  else renderRadarBar();
});

(async function setupRadar(){
  const cb = document.getElementById('lyRadar');
  if(!cb) return;
  cb.onchange = async e => {
    if(e.target.checked){
      const bar = document.getElementById('radarBar');
      if(bar) bar.innerHTML = `<div class="rdrow"><span class="rdinfo">${t('radarLoading')}</span></div>`;
      if(!radarFrames.length) await loadRadarFrames();
      if(!cb.checked) return;                               // ถูกปิดไปแล้วระหว่างโหลด (เช่น ปิดสถานีเรดาร์ทันที)
      if(!radarFrames.length){ renderRadarBar(); return; }
      showRadarFrame(radarIdx<0 ? radarFrames.length-1 : radarIdx);
    }else{
      radarStop();
      if(radarLayer){ map.removeLayer(radarLayer); radarLayer=null; }
      renderRadarBar();
    }
  };
  if(cb.checked) cb.onchange({target:cb});   // เปิดเป็นค่าเริ่มต้น (ติ๊กไว้ใน map.html)
})();

/* ---------- ปุ่มลัดบนแผนที่: ใกล้ฉัน · เฉพาะผิดปกติ · แชร์สรุป ---------- */
(function(){
  const st=document.createElement('style');
  st.textContent='.maptools{display:flex;flex-direction:column;gap:4px}.maptools button{width:34px;height:34px;border:none;border-radius:8px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.28);font-size:16px;cursor:pointer;line-height:1}.maptools button.on{background:var(--signal);color:#fff}';
  document.head.appendChild(st);
})();
/* ================= ชั้นข้อมูล สทนช. (clpp-radar.onwr.go.th) =================
 * 4 ชั้นจากหน้าเรดาร์ สทนช. ตัดเฉพาะจังหวัดนราธิวาส:
 *   1) เรดาร์คอมโพสิต TMD ย้อนหลัง 1 ชม. + คาดการณ์ (nowcast) 3 ชม. · PNG ทั้งประเทศ วางด้วย imageOverlay ตาม bounds ที่ API บอก
 *   2) ประมาณการฝนสะสม 3 ชม. ล่วงหน้า รายอำเภอ/ตำบล · choropleth จากสถิติของ สทนช. + ขอบเขตใน js/onwr-nara-*.geojson
 *   3) ฝนสถานีรายชั่วโมง (จุด / Heat · หน้าต่าง 1 ชม. / 24 ชม.)
 *   4) สถานีเรดาร์ที่รัศมี 240 กม. ครอบคลุมนราธิวาส (ตากใบ · หาดใหญ่ · สทิงพระ)
 * JSON ต้องผ่าน ONWR_PROXY (Cloudflare Worker · ดู onwr-proxy.worker.js) เพราะต้นทางไม่เปิด CORS
 * และ proxy กรองให้เหลือแค่นราธิวาสก่อนส่ง (ไฟล์ต้นทางใหญ่ถึง 8 MB) · ส่วนภาพ PNG โหลดตรงจาก clpp-radar.onwr.go.th ได้
 * dev: ตั้ง localStorage.onwr_proxy = 'http://localhost:8787' เพื่อชี้ไป worker ที่รันในเครื่อง */
const ONWR_PROXY = (()=>{ let o=null; try{ o = localStorage.getItem('onwr_proxy'); }catch(e){} return o || 'https://onwr-proxy.newusmanwaji.workers.dev'; })();
const ONWR_IMG = 'https://clpp-radar.onwr.go.th';
const ONWR_SRC = 'https://clpp-radar.onwr.go.th/';
map.createPane('onwrRadar'); map.getPane('onwrRadar').style.zIndex = 252;   // เหนือเรดาร์ Longdo (250) ใต้ขอบจังหวัด (350)
map.createPane('onwrHeat');  map.getPane('onwrHeat').style.zIndex  = 254;
map.createPane('onwrAccum'); map.getPane('onwrAccum').style.zIndex = 260;
map.createPane('onwrSites'); map.getPane('onwrSites').style.zIndex = 345;
map.createPane('onwrDots');  map.getPane('onwrDots').style.zIndex  = 420;   // เหนือ overlay (400) ใต้ marker (600)

const ONWR = {
  frames:null, idx:-1, layer:null, timer:null,            // 1) เรดาร์
  level:'district', geo:{}, zones:{}, accumLayer:null,     // 2) ฝนสะสม
  rain:null, rainMode:'dots', rainWin:'1h', rainLayer:null, // 3) ฝนสถานี
  sitesLayer:null, labels:true, sitesRadar:false           // 4) สถานีเรดาร์ · sitesRadar = เมฆฝน Longdo ถูกเปิดโดยปุ่มนี้
};
const onwrEl = id => document.getElementById(id);
const onwrOn = id => { const cb = onwrEl(id); return !!(cb && cb.checked); };
const onwrFetch = path => fetchJSON(`${ONWR_PROXY}/${path}`, 30000);
const onwrHHMM = ts => new Date(ts*1000).toLocaleTimeString(locale(), {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Bangkok'});
const onwrISO  = s => s ? new Date(s).toLocaleString(locale(), {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Bangkok'}) : '…';
const onwrLink = `<a href="${ONWR_SRC}" target="_blank" style="color:var(--signal)">clpp-radar.onwr.go.th ↗</a>`;
const onwrRGB  = a => `rgb(${a.join(',')})`;
/* หาชั้นสีแบบเดียวกับ backend ของ สทนช. (searchsorted ด้านขวา): ชั้น 0 = ต่ำกว่าเกณฑ์แรก ไม่ระบายสี */
const onwrClass = (v, breaks) => { let k=0; while(k<breaks.length && v>=breaks[k]) k++; return k; };
function onwrMsg(html){ const el = onwrEl('onwrMsg'); if(el) el.innerHTML = html || ''; }
/* แถบสีสำหรับ legend: ช่องสีชั้น 1..n + ป้ายช่วงค่าใต้ช่อง */
function onwrRamp(breaks, rgb){
  const cells=[], ticks=[];
  for(let k=1; k<=breaks.length; k++){
    const lo=breaks[k-1], hi=breaks[k];
    cells.push(`<i style="background:${onwrRGB(rgb[k])}"></i>`);
    ticks.push(`<span>${hi==null ? '≥'+lo : lo+'–'+hi}</span>`);
  }
  return `<div class="ramp">${cells.join('')}</div><div class="ticks">${ticks.join('')}</div>`;
}

/* ---- 1) เรดาร์คอมโพสิต TMD: ย้อนหลัง 1 ชม. + คาดการณ์ 3 ชม. (เฟรมละ 15 นาที) ---- */
async function onwrLoadFrames(){
  try{
    const j = await onwrFetch('frames');
    if(!j?.frames?.length || !j.bounds) throw new Error('empty');
    ONWR.frames = j;
    j.frames.forEach(f => { (new Image()).src = ONWR_IMG + f.url; });   // preload ให้เลื่อนดู/เล่นลื่น
    return true;
  }catch(e){ return false; }
}
/* เฟรม "ปัจจุบัน" = จุดตั้งต้นเมื่อเปิดชั้น (ไม่ใช่เฟรมสุดท้ายซึ่งเป็นคาดการณ์ +3 ชม.) */
function onwrPresentIdx(){
  const fr = ONWR.frames?.frames || [];
  const i = fr.findIndex(f => f.kind==='present');
  if(i>=0) return i;
  const n = fr.findIndex(f => f.kind==='nowcast');
  return n>0 ? n-1 : Math.max(0, fr.length-1);
}
function onwrShowFrame(i){
  const F = ONWR.frames; if(!F) return;
  const n = F.frames.length; ONWR.idx = (i+n)%n;
  const url = ONWR_IMG + F.frames[ONWR.idx].url;
  if(ONWR.layer) ONWR.layer.setUrl(url);
  else ONWR.layer = L.imageOverlay(url, F.bounds, {pane:'onwrRadar', opacity:.75, interactive:false,
    attribution:`เรดาร์ TMD © <a href="${ONWR_SRC}" target="_blank">สทนช.</a>`}).addTo(map);
  onwrRenderBar();
}
function onwrStop(){ if(ONWR.timer){ clearInterval(ONWR.timer); ONWR.timer=null; } onwrRenderBar(); }
function onwrPlay(){
  if(ONWR.timer || !ONWR.frames || ONWR.frames.frames.length<2) return;
  ONWR.timer = setInterval(()=>{ onwrShowFrame(ONWR.idx >= ONWR.frames.frames.length-1 ? 0 : ONWR.idx+1); }, 700);
  onwrRenderBar();
}
function onwrTogglePlay(){ ONWR.timer ? onwrStop() : onwrPlay(); }
function onwrRenderBar(){
  const bar = onwrEl('onwrBar'); if(!bar) return;
  if(!ONWR.layer || !map.hasLayer(ONWR.layer)){ bar.innerHTML=''; return; }
  const F = ONWR.frames;
  if(!F){ bar.innerHTML = `<div class="rdrow"><span class="rdinfo">${t('onwrFail')}</span></div>`; return; }
  const f = F.frames[ONWR.idx];
  const fc = f.kind==='nowcast', now = f.kind==='present';
  const tag = fc ? `${t('onwrFc')} +${f.offset_min} ${t('onwrMin')}` : (now ? t('radarNow') : `${t('onwrObs')} ${f.offset_min} ${t('onwrMin')}`);
  const stale = F.stale ? ` · <b style="color:var(--st-warn)">${t('onwrStale')} ${Math.round(F.age_min)} ${t('onwrMin')}</b>` : '';
  bar.innerHTML = `<div class="rdrow">
      <button class="rdbtn" onclick="onwrTogglePlay()" title="${t('radarPlay')}">${ONWR.timer?'⏸':'▶'}</button>
      <input class="rdslider" type="range" min="0" max="${F.frames.length-1}" value="${ONWR.idx}" oninput="onwrStop();onwrShowFrame(+this.value)">
      <span class="rdtime ${fc?'fc':(now?'now':'')}">${onwrHHMM(f.time)} · ${tag}</span>
    </div>
    <div class="rdnote">${t('onwrBase')} ${onwrHHMM(F.frames[onwrPresentIdx()].time)}${stale} · TMD/${onwrLink}</div>`;
}
async function onwrSetRadar(on){
  const bar = onwrEl('onwrBar');
  if(on){
    // ไม่ซ้อนภาพกับเรดาร์ Longdo: เปิดอันนี้ = ปิดอันนั้น (และกลับกัน ดู setupOnwr)
    const lg = onwrEl('lyRadar');
    if(lg && lg.checked){ lg.checked=false; lg.dispatchEvent(new Event('change')); }
    if(bar) bar.innerHTML = `<div class="rdrow"><span class="rdinfo">${t('onwrLoading')}</span></div>`;
    if(!ONWR.frames) await onwrLoadFrames();
    if(!onwrOn('lyOnwrRadar')) return;                       // ผู้ใช้ปิดไปแล้วระหว่างโหลด
    if(!ONWR.frames){
      // สทนช. ล่ม → สลับไปเรดาร์ Longdo (โหลดตรง ไม่ผ่าน proxy) แทนการค้างข้อความ error · ปิดช่อง สทนช. ก่อน
      // เพื่อไม่ให้ตัวฟัง change ของ lyRadar (ใน setupOnwr) วนมาปิดซ้ำ
      onwrEl('lyOnwrRadar').checked = false;
      if(bar) bar.innerHTML = '';
      if(lg){ lg.checked = true; lg.dispatchEvent(new Event('change')); }
      onwrMsg(t('onwrUseLongdo'));
      buildLegend();
      return;
    }
    if(onwrEl('onwrMsg')?.textContent === t('onwrUseLongdo')) onwrMsg('');   // สทนช. กลับมาแล้ว
    onwrShowFrame(ONWR.idx<0 ? onwrPresentIdx() : ONWR.idx);
  }else{
    onwrStop();
    if(ONWR.layer){ map.removeLayer(ONWR.layer); ONWR.layer=null; }
    onwrRenderBar();
  }
  buildLegend();
}
/* ดึงรายการเฟรมใหม่ทุก 5 นาทีเฉพาะตอนเปิดชั้นอยู่และไม่ได้กำลังเล่นภาพ · ถ้าดูเฟรมปัจจุบันอยู่ให้ตามไปเฟรมปัจจุบันรอบใหม่ */
every(5*60*1000, async ()=>{
  if(!ONWR.layer || !map.hasLayer(ONWR.layer) || ONWR.timer) return;
  const wasPresent = ONWR.idx === onwrPresentIdx();
  if(await onwrLoadFrames()){ onwrShowFrame(wasPresent ? onwrPresentIdx() : Math.min(ONWR.idx, ONWR.frames.frames.length-1)); buildLegend(); }
});

/* ---- 2) ประมาณการฝนสะสม 3 ชม. ล่วงหน้า รายอำเภอ/ตำบล ----
   สถิติ (max_mm / mean_mm / covered_px ต่อโซน + max_mm_hr ต่อเฟรม) คำนวณโดย backend สทนช. จากเฟรม nowcast 13 เฟรม
   ขอบเขตโซนดึงจาก static geojson ของ สทนช. มาตัดเฉพาะ TH96 เก็บไว้ในเว็บ (pcode ตรงกัน) */
const ONWR_GEO = {district:'js/onwr-nara-districts.geojson', subdistrict:'js/onwr-nara-subdistricts.geojson'};
async function onwrLoadZones(level){
  const [geo, st] = await Promise.all([
    ONWR.geo[level] || fetchJSON(ONWR_GEO[level], 30000),
    onwrFetch(`zones?level=${level}`)
  ]);
  st._acc = new Map((st.accum?.zones || []).map(z => [z.pcode, z]));
  st._fr = new Map();                                        // pcode → [{time, offset_min, kind, max_mm_hr}]
  for(const f of st.frames || []) for(const z of f.zones || []){
    if(!st._fr.has(z.pcode)) st._fr.set(z.pcode, []);
    st._fr.get(z.pcode).push({time:f.time, offset_min:f.offset_min, kind:f.kind, max_mm_hr:z.max_mm_hr});
  }
  ONWR.geo[level] = geo; ONWR.zones[level] = st;
}
const onwrZoneName = p => p.name_th || '';
const ONWR_UNFILLED = {color:'#8b949e', weight:.7, opacity:.35, fillOpacity:0};
function onwrAccumStyle(feat){
  const st = ONWR.zones[ONWR.level], rec = st?._acc.get(feat.properties.pcode);
  if(!st?.accum || !rec || !rec.covered_px || rec.max_mm==null) return ONWR_UNFILLED;
  const k = onwrClass(rec.max_mm, st.accum.breaks_mm);
  if(k===0) return ONWR_UNFILLED;
  const col = onwrRGB(st.accum.breaks_rgb[k]);
  return {color:col, weight:.9, opacity:.8, fillColor:col, fillOpacity:.62};   // พาเลตต์ สทนช. ออกแบบบนแผนที่มืด · ลดความทึบบนแผนที่สว่าง
}
/* full=false → tooltip สั้น (hover) · full=true → popup (คลิก) มีความแรงสูงสุด/เวลาเริ่มตก/คำเตือนความครอบคลุม */
function onwrAccumInfo(feat, full){
  const p = feat.properties, st = ONWR.zones[ONWR.level], A = st?.accum;
  const sub = p.district_th ? ` <span style="color:var(--muted)">${esc('อ.'+p.district_th)}</span>` : '';
  const head = `<b>${esc(onwrZoneName(p))}</b>${sub}`;
  const rec = st?._acc.get(p.pcode);
  if(!A || !rec || !rec.covered_px || rec.max_mm==null) return `${head}<br><span style="color:var(--muted)">${A ? t('onwrNoRadar') : t('onwrNoNowcast')}</span>`;
  let s = `${head}<br>${t('onwrAccMax')}: <b>${fmt(rec.max_mm,1)}</b> ${t('onwrMm')}`;
  if(rec.mean_mm!=null) s += `<br>${t('onwrAccMean')}: ${fmt(rec.mean_mm,1)} ${t('onwrMm')}`;
  if(!full) return s;
  // "ฝนตกอยู่แล้ว / เริ่มตกในอีก X นาที" อ่านจากค่าสูงสุดต่อเฟรม · เกณฑ์ฝนตก = ระดับแรกของสเกลเรดาร์ (0.21 มม./ชม.)
  const WET = ONWR.frames?.levels_mm_hr?.[0] ?? 0.21;
  const fr = st._fr.get(p.pcode) || [];
  const pres = fr.find(x => x.kind==='present');
  const raining = !!(pres && pres.max_mm_hr!=null && pres.max_mm_hr>=WET);
  let peak=null, onset=null;
  for(const x of fr){
    if(x.kind!=='nowcast' || x.max_mm_hr==null) continue;
    if(peak==null || x.max_mm_hr>peak) peak = x.max_mm_hr;
    if(onset==null && x.max_mm_hr>=WET) onset = x.offset_min;
  }
  if(peak!=null) s += `<br>${t('onwrPeak')}: ${fmt(peak,1)}`;
  s += raining ? `<br>${t('onwrRaining')}` : (onset!=null ? `<br>${t('onwrOnset')} ${onset} ${t('onwrMin')}` : '');
  const cov = rec.total_px ? Math.round(100*rec.covered_px/rec.total_px) : 0;
  if(cov < Math.round((A.low_coverage_frac||0)*100)) s += `<br><span style="color:var(--st-warn)">⚠ ${t('onwrCov')} ${cov}%</span>`;
  const base = (st.frames||[]).find(f => f.kind==='present')?.time;
  s += `<div style="font-size:10.5px;color:var(--muted);margin-top:4px">${base ? `${t('onwrBase')} ${onwrHHMM(base)} · ` : ''}TMD/${onwrLink}</div>`;
  return s;
}
function onwrSyncSeg(){
  document.querySelectorAll('#onwrLevelSeg button').forEach(b => b.classList.toggle('active', b.dataset.level===ONWR.level));
  document.querySelectorAll('#onwrRainSeg button').forEach(b => b.classList.toggle('active', b.dataset.mode===ONWR.rainMode));
  document.querySelectorAll('#onwrWinSeg button').forEach(b => b.classList.toggle('active', b.dataset.win===ONWR.rainWin));
}
async function onwrBuildAccum(){
  if(ONWR.accumLayer){ map.removeLayer(ONWR.accumLayer); ONWR.accumLayer=null; }
  if(!ONWR.zones[ONWR.level] || !ONWR.geo[ONWR.level]){
    try{ await onwrLoadZones(ONWR.level); }
    catch(e){
      // ระดับตำบลไฟล์ต้นทาง 8 MB proxy อาจหมดเวลา → ถอยไปรายอำเภอแทน
      if(ONWR.level==='subdistrict'){ try{ await onwrLoadZones('district'); ONWR.level='district'; onwrSyncSeg(); }catch(e2){} }
    }
  }
  if(!onwrOn('lyOnwrAccum')) return true;                    // ผู้ใช้ปิดไปแล้วระหว่างโหลด
  const st = ONWR.zones[ONWR.level], geo = ONWR.geo[ONWR.level];
  if(!st || !geo) return false;
  ONWR.accumLayer = L.geoJSON(geo, {pane:'onwrAccum', style:onwrAccumStyle,
    onEachFeature:(f,l)=>{
      l.bindTooltip(()=>onwrAccumInfo(f,false), {sticky:true});
      l.bindPopup(()=>onwrAccumInfo(f,true), {maxWidth:280});
    }}).addTo(map);
  return true;
}
/* สรุปใต้ปุ่ม: พื้นที่ที่คาดว่าฝนมากสุด + เวลาฐาน · ฝนต่ำกว่าเกณฑ์สีแรก (1 มม.) แผนที่จะไม่มีสี ต้องบอกไว้ ไม่งั้นดูเหมือนโหลดไม่ขึ้น */
function onwrAccumNote(){
  const st = ONWR.zones[ONWR.level], A = st?.accum;
  if(!A) return t('onwrNoNowcast');
  const base = (st.frames||[]).find(f => f.kind==='present')?.time ?? st.generated;
  const age = base ? Math.round((Date.now()/1000 - base)/60) : null;
  const from = base ? ` · จากเรดาร์ ${onwrHHMM(base)} น.${age > 90 ? ` <b style="color:var(--st-warn)">ข้อมูลเก่า ${age} นาที ไม่ควรใช้คาดการณ์</b>` : ''}` : '';
  const top = (A.zones||[]).filter(z => z.covered_px && z.max_mm!=null).sort((a,b) => b.max_mm - a.max_mm)[0];
  if(!top) return t('onwrNoRadar') + from;
  const f = ONWR.geo[ONWR.level]?.features?.find(x => x.properties.pcode===top.pcode)?.properties;
  const pre = ONWR.level==='district' ? 'อ.' : 'ต.', where = f ? `${pre}${esc(onwrZoneName(f))}` : '';
  const min = A.breaks_mm?.[0] ?? 1;
  return top.max_mm < min
    ? `3 ชม.ข้างหน้าคาดฝนน้อยกว่า ${min} มม. ทุกพื้นที่ (แผนที่จึงไม่มีสี)${from}`
    : `3 ชม.ข้างหน้าคาดฝนมากสุด <b>${where} ${fmt(top.max_mm,1)} มม.</b>${from}`;
}
async function onwrSetAccum(on){
  if(on){
    onwrMsg(t('onwrLoading'));
    const ok = await onwrBuildAccum();
    onwrMsg(!ok ? `${t('lyOnwrAccum')}: ${t('onwrFail')}` : onwrAccumNote());
  }else{
    if(ONWR.accumLayer){ map.removeLayer(ONWR.accumLayer); ONWR.accumLayer=null; }
    onwrMsg('');                                             // ล้างข้อความค้าง (รวมกรณีโหลดไม่สำเร็จ) เมื่อปิดชั้น
  }
  // พื้นสีโซนลุ่มน้ำปนกับสีฝนจนอ่านค่าไม่ได้ → ซ่อนพื้นโซนระหว่างเปิดชั้นนี้ (ปุ่มโซนลุ่มน้ำยังอยู่สถานะเดิม)
  map.getPane('zones').style.display = ONWR.accumLayer ? 'none' : '';
  buildLegend();
}
function onwrSetLevel(level){
  if(ONWR.level===level) return;
  ONWR.level = level; onwrSyncSeg();
  if(onwrOn('lyOnwrAccum')) onwrSetAccum(true);
}

/* ---- 3) ฝนสถานีรายชั่วโมง (ทุกหน่วยงานที่ สทนช. รวบรวม) ---- */
const ONWR_AGENCY = {DWR:'กรมทรัพยากรน้ำ', HII:'สสน.', RID:'กรมชลประทาน', DISASTER:'ปภ.', TMD:'กรมอุตุนิยมวิทยา'};
async function onwrLoadRain(){
  const j = await onwrFetch('rain_stations');
  if(!j?.stations || !j.windows || !j.fields) throw new Error('empty');
  j._f = Object.fromEntries(j.fields.map((f,i)=>[f,i]));      // ชื่อคอลัมน์ → index (แถวสถานีเป็น array)
  ONWR.rain = j;
}
const onwrRainSpec = () => ONWR.rain.windows[ONWR.rainWin] || ONWR.rain.windows['1h'];
const onwrRainVal = s => { const f = ONWR.rain._f; return ONWR.rainWin==='24h' ? s[f.mm24] : s[f.mm]; };
const onwrNum = (v,d=1) => v==null ? '–' : fmt(v,d);
function onwrRainPopup(s){
  const R = ONWR.rain, f = R._f;
  const hist = s[f.hist] || [], hours = R.hours || [];
  const mx = Math.max(5, ...hist.filter(v => v!=null));
  const bars = hist.map((v,i)=>{
    const h = v==null ? 0 : Math.max(2, Math.round(28*v/mx));
    const lbl = hours[i] ? new Date(hours[i]).toLocaleTimeString(locale(), {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Bangkok'}) : '';
    return `<div style="flex:1;text-align:center;min-width:0">
      <div style="height:30px;display:flex;align-items:flex-end;justify-content:center"><div style="width:70%;height:${h}px;background:${v==null?'var(--outline)':'var(--data)'};border-radius:2px 2px 0 0"></div></div>
      <div style="font-size:9px;color:var(--muted)">${lbl}</div><div style="font-size:9.5px;font-weight:600">${onwrNum(v)}</div></div>`;
  }).join('');
  const obs = s[f.obs];
  const stale = obs ? (Date.now()-new Date(obs).getTime())/60000 > (R.stale_after_min||90) : true;
  return `<div style="font-size:12px;line-height:1.5;min-width:220px">
    <b style="font-size:13px">${esc(s[f.name])}</b><br>
    <span style="color:var(--muted)">${esc(s[f.prov])}</span><br>
    ${t('onwrAgency')}: ${esc(ONWR_AGENCY[s[f.agency]] || s[f.agency])}<br>
    ${t('onwrRainNow')}: <b>${onwrNum(s[f.mm])}</b> ${t('onwrMm')}${s[f.src]===1 ? ` <span style="color:var(--muted)">(${t('onwrDerived')})</span>` : ''}<br>
    ${t('onwrRain12')}: ${onwrNum(s[f.mm12])} · ${t('onwrRain24')}: <b>${onwrNum(s[f.mm24])}</b> ${t('onwrMm')}
    <div style="font-size:10.5px;color:var(--muted);margin-top:4px">${t('onwrHist')}</div>
    <div style="display:flex;gap:2px">${bars}</div>
    <div style="font-size:10.5px;color:${stale?'var(--st-warn)':'var(--muted)'};margin-top:4px">${t('onwrLastObs')} ${onwrISO(obs)}${stale ? ' · '+t('onwrStale') : ''} · ${onwrLink}</div>
  </div>`;
}
function onwrBuildRain(){
  if(ONWR.rainLayer){ map.removeLayer(ONWR.rainLayer); ONWR.rainLayer=null; }
  const R = ONWR.rain; if(!R) return;
  const spec = onwrRainSpec(), f = R._f, g = L.layerGroup();
  if(ONWR.rainMode==='heat' && spec.heat_bounds){
    // ภาพ heat ทั้งประเทศจาก backend สทนช. (interpolate จากสถานี) · g= ผูกกับรอบข้อมูลกัน cache เก่า
    L.imageOverlay(`${ONWR_IMG}/api/rain_heat?w=${ONWR.rainWin}&g=${R.generated}`, spec.heat_bounds,
      {pane:'onwrHeat', opacity:.6, interactive:false}).addTo(g);
  }else{
    for(const s of R.stations){
      if(!inBbox(s[f.lat], s[f.lon])) continue;
      const v = onwrRainVal(s), k = v==null ? 0 : onwrClass(v, spec.breaks_mm), wet = k>0;
      L.circleMarker([s[f.lat], s[f.lon]], {pane:'onwrDots', radius: wet?7:4, color:'#fff', weight:1.5, opacity:.9,
          fillColor:onwrRGB(spec.dot_rgb[k]), fillOpacity: wet?.95:.5})
        .bindTooltip(`${esc(s[f.name])} · ${onwrNum(v)} ${t('onwrMm')}`, {direction:'top', offset:[0,-6]})
        .bindPopup(()=>onwrRainPopup(s), {maxWidth:300}).addTo(g);
    }
  }
  ONWR.rainLayer = g.addTo(map);
}
async function onwrSetRain(on){
  if(on){
    onwrMsg(t('onwrLoading'));
    if(!ONWR.rain){ try{ await onwrLoadRain(); }catch(e){ onwrMsg(`${t('lyOnwrRain')}: ${t('onwrFail')}`); buildLegend(); return; } }
    onwrMsg('');
    if(onwrOn('lyOnwrRain')) onwrBuildRain();
  }else{
    if(ONWR.rainLayer){ map.removeLayer(ONWR.rainLayer); ONWR.rainLayer=null; }
    onwrMsg('');
  }
  buildLegend();
}
function onwrSetRainMode(mode){ ONWR.rainMode = mode; onwrSyncSeg(); if(ONWR.rainLayer){ onwrBuildRain(); buildLegend(); } }
function onwrSetRainWin(w){ ONWR.rainWin = w; onwrSyncSeg(); if(ONWR.rainLayer){ onwrBuildRain(); buildLegend(); } }

/* ---- 4) สถานีเรดาร์ที่ครอบคลุมนราธิวาส (จากรายการ 23 สถานีของ สทนช. · รัศมี 240 กม.) ---- */
const ONWR_SITES = [
  {code:'NRT', name:'สถานีเรดาร์นราธิวาส (ตากใบ)', en:'Narathiwat (Tak Bai) radar', lat:6.440442, lon:101.79196, r:240000, type:'C-Band'},
  {code:'HYI', name:'สถานีเรดาร์หาดใหญ่',          en:'Hat Yai radar',               lat:6.933,    lon:100.393,   r:240000, type:'C-Band'},
  {code:'STP', name:'สถานีเรดาร์สทิงพระ',          en:'Sathing Phra radar',          lat:7.449722, lon:100.46,    r:240000, type:'S-Band'}
];
function onwrBuildSites(){
  if(ONWR.sitesLayer){ map.removeLayer(ONWR.sitesLayer); ONWR.sitesLayer=null; }
  const g = L.layerGroup();
  for(const s of ONWR_SITES){
    const name = s.name;
    L.circle([s.lat,s.lon], {pane:'onwrSites', radius:s.r, color:'#475569', weight:1.2, opacity:.7, dashArray:'6 4',
      fill:true, fillColor:'#475569', fillOpacity:.03, interactive:false}).addTo(g);
    const m = L.circleMarker([s.lat,s.lon], {pane:'onwrDots', radius:7, color:'#fff', weight:2, fillColor:'#142256', fillOpacity:1})
      .bindPopup(`<div style="font-size:12px;line-height:1.5"><b style="font-size:13px">${esc(name)}</b> <span style="color:var(--muted)">${s.code}</span><br>
        ${t('onwrSiteType')}: ${s.type}<br>${t('onwrSiteRadius')}: ${s.r/1000} ${t('onwrKm')}<br>${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}<br>
        <span style="color:var(--muted);font-size:10.5px">${t('onwrSiteSrc')} · ${onwrLink}</span></div>`);
    if(ONWR.labels) m.bindTooltip(esc(name.replace(/^สถานีเรดาร์/,'').replace(/ radar$/,'')), {permanent:true, direction:'right', offset:[8,0], className:'onwrlbl'});
    m.addTo(g);
  }
  ONWR.sitesLayer = g.addTo(map);
}
/* เปิดสถานีเรดาร์ = แสดงเมฆฝนจากเรดาร์ Longdo (weather.longdo.com) ด้วย ถ้ายังไม่มีเรดาร์ชั้นใดเปิดอยู่
   (ถ้าเปิดเรดาร์ TMD ของ สทนช. อยู่แล้วก็เห็นเมฆฝนอยู่แล้ว ไม่สลับให้) · ปิดสถานีเรดาร์ = ปิดเมฆฝนคืนเฉพาะที่ปุ่มนี้เปิดให้
   ผู้ใช้สลับ "เรดาร์ฝน" เองระหว่างนั้น → ล้าง sitesRadar (ดูตัวฟังใน setupOnwr) จะได้ไม่ไปปิดชั้นที่ผู้ใช้ตั้งใจเปิด */
function onwrSetSites(on){
  const lg = onwrEl('lyRadar');
  if(on){
    onwrBuildSites();
    if(lg && !lg.checked && !onwrOn('lyOnwrRadar')){
      lg.checked = true; lg.dispatchEvent(new Event('change'));
      ONWR.sitesRadar = true;
    }
  }else{
    if(ONWR.sitesLayer){ map.removeLayer(ONWR.sitesLayer); ONWR.sitesLayer=null; }
    if(ONWR.sitesRadar && lg && lg.checked){ lg.checked = false; lg.dispatchEvent(new Event('change')); }
    ONWR.sitesRadar = false;
  }
  buildLegend();
}
function onwrSetLabels(on){ ONWR.labels = on; if(ONWR.sitesLayer) onwrBuildSites(); }

/* ---- legend / ภาษา / รีเฟรช ---- */
function onwrLegendHTML(){
  let s = '';
  const F = ONWR.frames;
  if(ONWR.layer && map.hasLayer(ONWR.layer) && F?.levels_rgb){
    const cells = F.levels_rgb.map(c => `<i style="background:${onwrRGB(c)}"></i>`).join('');
    const ticks = [0,4,8,12,16,20].map(i => `<span>${F.levels_mm_hr[i] < 1 ? F.levels_mm_hr[i] : Math.round(F.levels_mm_hr[i])}</span>`).join('');
    s += `<h4>${t('legOnwrRadar')}</h4><div class="ramp">${cells}</div><div class="ticks">${ticks}</div>`;
  }
  const st = ONWR.zones[ONWR.level];
  if(ONWR.accumLayer && st?.accum) s += `<h4>${t('legOnwrAccum')}</h4>${onwrRamp(st.accum.breaks_mm, st.accum.breaks_rgb)}`;
  if(ONWR.rainLayer && ONWR.rain){
    const sp = onwrRainSpec();
    s += `<h4>${t(ONWR.rainWin==='24h' ? 'legOnwrRain24' : 'legOnwrRain1')}</h4>${onwrRamp(sp.breaks_mm, ONWR.rainMode==='heat' ? sp.breaks_rgb : sp.dot_rgb)}`;
  }
  if(ONWR.sitesLayer) s += `<h4>${t('legOnwrSites')}</h4>`;
  return s;
}
function onwrApplyLang(){
  [['tOnwrCap','onwrCap'],['tOnwrRadar','lyOnwrRadar'],['tOnwrAccum','lyOnwrAccum'],['tOnwrRain','lyOnwrRain'],
   ['tOnwrSites','lyOnwrSites'],['tOnwrLabels','lyOnwrLabels'],['sgDist','sgDist'],['sgSub','sgSub'],
   ['sgDots','sgDots'],['sgHeat','sgHeat'],['sgW1','sgW1'],['sgW24','sgW24']]
    .forEach(([id,k])=>{ const el = onwrEl(id); if(el) el.textContent = t(k); });
  onwrRenderBar();
  if(ONWR.sitesLayer) onwrBuildSites();                      // ป้ายชื่อสถานีตามภาษา
}
/* เรียกจาก loadAll (ปุ่มรีเฟรช/ทุก 10 นาที): โหลดใหม่เฉพาะชั้น สทนช. ที่เปิดอยู่ */
async function loadOnwrActive(){
  const jobs = [];
  if(onwrOn('lyOnwrRain') && ONWR.rain) jobs.push(onwrLoadRain().then(()=>{ if(ONWR.rainLayer) onwrBuildRain(); }));
  if(onwrOn('lyOnwrAccum') && ONWR.zones[ONWR.level])
    jobs.push(onwrLoadZones(ONWR.level).then(()=>{ if(ONWR.accumLayer){ ONWR.accumLayer.setStyle(onwrAccumStyle); onwrMsg(onwrAccumNote()); } }));
  if(!jobs.length) return;
  await Promise.all(jobs);
  buildLegend();
}
(function setupOnwr(){
  const wire = (id, fn) => { const el = onwrEl(id); if(el) el.onchange = e => fn(e.target.checked); };
  wire('lyOnwrRadar', onwrSetRadar); wire('lyOnwrAccum', onwrSetAccum); wire('lyOnwrRain', onwrSetRain);
  wire('lyOnwrSites', onwrSetSites); wire('lyOnwrLabels', onwrSetLabels);
  // เปิดเรดาร์ Longdo → ปิดเรดาร์ สทนช. (คู่กับ onwrSetRadar)
  const lg = onwrEl('lyRadar');
  if(lg) lg.addEventListener('change', e => {
    ONWR.sitesRadar = false;                                 // ชั้นเรดาร์ Longdo เปลี่ยนสถานะ → ไม่ถือว่าปุ่มสถานีเรดาร์เป็นเจ้าของอีก (onwrSetSites ตั้งคืนหลัง dispatch)
    if(e.target.checked && onwrOn('lyOnwrRadar')){ onwrEl('lyOnwrRadar').checked=false; onwrSetRadar(false); }
  });
  document.querySelectorAll('#onwrLevelSeg button').forEach(b => b.onclick = () => onwrSetLevel(b.dataset.level));
  document.querySelectorAll('#onwrRainSeg button').forEach(b => b.onclick = () => onwrSetRainMode(b.dataset.mode));
  document.querySelectorAll('#onwrWinSeg button').forEach(b => b.onclick = () => onwrSetRainWin(b.dataset.win));
  onwrSyncSeg();
})();

/* ================= โซนลุ่มน้ำรายอำเภอ =================
 * ระบายสีอำเภอทั้ง 13 อำเภอเป็น 3 กลุ่มตามแผนที่ในเอกสารนำเสนอ นรม.
 * (ขอบเขตอำเภอใช้ไฟล์เดียวกับชั้นฝนสะสม สทนช. · จับคู่ด้วย pcode)
 * อำเภอที่คร่อมสองลุ่มน้ำ (จะแนะ · สุคิริน · ตากใบ) จัดเข้ากลุ่มที่กินพื้นที่ส่วนใหญ่ในแผนที่ต้นฉบับ
 * บาเจาะใช้สีเดียวกับรือเสาะ (ตามที่เจ้าของเว็บกำหนด) */
const ZONES = [
  {th:'ลุ่มน้ำสายบุรี',     en:'Sai Buri basin',     ms:'Lembangan Sai Buri',     fill:'#d6b06e', line:'#c2410c', pcodes:['TH9606','TH9607','TH9612','TH9609','TH9603']},  // รือเสาะ ศรีสาคร จะแนะ สุคิริน บาเจาะ
  {th:'ลุ่มน้ำบางนรา',      en:'Bang Nara basin',    ms:'Lembangan Bang Nara',    fill:'#2dd4bf', line:'#16a34a', pcodes:['TH9601','TH9604','TH9605','TH9613','TH9602']},  // เมือง ยี่งอ ระแงะ เจาะไอร้อง ตากใบ
  {th:'ลุ่มน้ำสุไหงโก-ลก',  en:'Su-ngai Kolok basin', ms:'Lembangan Sungai Golok', fill:'#c4b5fd', line:'#db2777', pcodes:['TH9611','TH9610','TH9608']}   // สุไหงปาดี สุไหงโก-ลก แว้ง
];
const ZONE_BY_PCODE = new Map(ZONES.flatMap(z => z.pcodes.map(c => [c, z])));
const zoneName = z => z.th;
map.createPane('zones'); map.getPane('zones').style.zIndex = 240;   // ใต้เรดาร์ (250) และขอบจังหวัด (350)
let zoneLayer = null;
async function zoneBuild(){
  const geo = ONWR.geo.district || (ONWR.geo.district = await fetchJSON(ONWR_GEO.district, 30000));
  if(!onwrOn('lyZone')) return;                              // ผู้ใช้ปิดไปแล้วระหว่างโหลด
  if(zoneLayer) map.removeLayer(zoneLayer);
  zoneLayer = L.geoJSON(geo, {pane:'zones',
    style: f => { const z = ZONE_BY_PCODE.get(f.properties.pcode);
      return z ? {color:z.line, weight:2, opacity:.9, fillColor:z.fill, fillOpacity:.35} : ONWR_UNFILLED; },
    onEachFeature: (f,l) => l.bindTooltip(() => {
      const z = ZONE_BY_PCODE.get(f.properties.pcode);
      return `<b>${esc('อ.' + onwrZoneName(f.properties))}</b>${z ? `<br>${esc(zoneName(z))}` : ''}`;
    }, {sticky:true})
  }).addTo(map);
  buildLegend();
}
function zoneSet(on){
  if(on) zoneBuild().catch(()=>{});
  else{ if(zoneLayer){ map.removeLayer(zoneLayer); zoneLayer=null; } buildLegend(); }
}
function zoneLegendHTML(){
  if(!zoneLayer || !map.hasLayer(zoneLayer)) return '';
  return `<h4>${t('legZone')}</h4>` + ZONES.map(z =>
    `<div class="lg"><span class="sw sq" style="background:${z.fill};border:2px solid ${z.line}"></span>${esc(zoneName(z))}</div>`).join('');
}
(function setupZones(){
  const cb = onwrEl('lyZone'); if(!cb) return;
  cb.onchange = e => zoneSet(e.target.checked);
  if(cb.checked) zoneSet(true);
})();

/* ---------- ปุ่มลัดบนแผนที่ ---------- */
let wlFilterAbnormal=false, meMarker=null;
const toolCtl=L.control({position:'topleft'});
toolCtl.onAdd=()=>{ const d=L.DomUtil.create('div','maptools');
  d.innerHTML='<button id="btnNear" title="ใกล้ฉัน">📍</button><button id="btnAbn" title="เฉพาะสถานีผิดปกติ">⚠</button><button id="btnShare" title="แชร์สรุปสถานการณ์">📷</button>';
  L.DomEvent.disableClickPropagation(d); return d; };
toolCtl.addTo(map);
document.getElementById('btnNear').onclick=locateMe;
document.getElementById('btnAbn').onclick=toggleAbnormal;
document.getElementById('btnShare').onclick=shareSnapshot;

function locateMe(){
  if(!navigator.geolocation){ alert('อุปกรณ์ไม่รองรับการหาตำแหน่ง'); return; }
  const b=document.getElementById('btnNear'); b.textContent='⏳';
  navigator.geolocation.getCurrentPosition(p=>{
    b.textContent='📍'; const ll=[p.coords.latitude,p.coords.longitude];
    if(meMarker) map.removeLayer(meMarker);
    meMarker=L.circleMarker(ll,{radius:9,color:'var(--data)',weight:3,fillColor:'var(--data)',fillOpacity:.9}).addTo(map).bindPopup('ตำแหน่งของคุณ').openPopup();
    map.setView(ll,12,{animate:true});
  }, e=>{ b.textContent='📍'; alert('หาตำแหน่งไม่ได้: '+e.message); }, {enableHighAccuracy:true,timeout:10000});
}
function toggleAbnormal(){
  wlFilterAbnormal=!wlFilterAbnormal;
  document.getElementById('btnAbn').classList.toggle('on',wlFilterAbnormal);
  if(wlFilterAbnormal && !map.hasLayer(gWL)){ map.addLayer(gWL); const cb=document.getElementById('lyWL'); if(cb)cb.checked=true; }
  applyWlFilter();
}
function applyWlFilter(){
  wlStations.forEach(s=>{ const m=markersById[s.id]; if(!m) return;
    const show=!wlFilterAbnormal || WL_URGENT.has(wlBucket(s));
    if(show){ if(!gWL.hasLayer(m)) m.addTo(gWL); } else if(gWL.hasLayer(m)) gWL.removeLayer(m); });
}
function shareSnapshot(){
  const all=allWl(), over=all.filter(s=>wlBucket(s)==='overflow'), high=all.filter(s=>['near','watch','high'].includes(wlBucket(s)));
  const top=[...over,...high].sort((a,b)=>(b.pct??-1)-(a.pct??-1)).slice(0,6);
  const W=720,H=210+top.length*28+40, c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d');
  x.fillStyle='#0f172a'; x.fillRect(0,0,W,H);
  x.fillStyle='#fb923c'; x.fillRect(0,0,W,60);
  x.fillStyle='#fff'; x.font='bold 23px sans-serif'; x.fillText('สรุปสถานการณ์น้ำ ชายแดนใต้', 20, 39);
  x.font='13px sans-serif'; x.fillStyle='#94a3b8';
  x.fillText('ณ '+new Date().toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short'}), 20, 84);
  x.font='bold 38px sans-serif'; x.fillStyle='#f87171'; x.fillText(String(over.length), 40, 142);
  x.fillStyle='#fbbf24'; x.fillText(String(high.length), 240, 142);
  x.font='13px sans-serif'; x.fillStyle='#cbd5e1';
  x.fillText('สถานีล้นตลิ่ง', 40, 166); x.fillText('น้ำมากถึงใกล้ตลิ่ง', 240, 166);
  const miss=missingSrc(); if(miss.length){ x.fillStyle='#fbbf24'; x.fillText(('ข้อมูลไม่ครบ: ขาด '+miss.join(' · ')).slice(0,60), 240, 84); }
  let yy=208; x.font='14px sans-serif';
  top.forEach(s=>{ x.fillStyle=(WL_CLASSES[s.cls]||{color:'#888'}).color; x.fillRect(20,yy-12,10,10);
    x.fillStyle='#e2e8f0'; x.fillText(`${s.code||''} ${s.name} (อ.${s.amphoe}) ${s.pct!=null?Math.round(s.pct)+'%':''}`.slice(0,58), 38, yy); yy+=28; });
  x.fillStyle='#64748b'; x.font='12px sans-serif'; x.fillText('waterchaidantai.com/map.html', 20, H-14);
  c.toBlob(b=>{ if(!b){ alert('สร้างภาพไม่สำเร็จ'); return; }
    const f=new File([b],'situation.png',{type:'image/png'});
    if(navigator.canShare && navigator.canShare({files:[f]})){ navigator.share({files:[f],title:'สรุปสถานการณ์น้ำ',text:'สรุปสถานการณ์น้ำ ชายแดนใต้'}).catch(()=>{}); }
    else { const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='situation.png'; a.click(); }
  });
}

function mkIcon(cls, color, size, text, blink){
  return L.divIcon({
    className:'',
    html:`<div class="mk ${cls} ${blink?'blink':''}" style="width:${size}px;height:${size}px;background:${color};font-size:${Math.round(size*0.42)}px"><span>${text||''}</span></div>`,
    iconSize:[size,size], iconAnchor:[size/2,size/2]
  });
}

/* ---------- คำอธิบายสัญลักษณ์ ---------- */
/* เริ่มแบบพับเหลือแค่ปุ่มทุกขนาดจอ แตะ/คลิกเพื่อกาง
   ปุ่มอยู่ใต้เนื้อหา: กล่องชิดมุมล่าง กางแล้วโตขึ้นด้านบน ปุ่มจึงอยู่ที่เดิมให้แตะพับได้ทันที
   เก็บสถานะไว้ในตัวแปร เพราะ buildLegend ถูกเรียกสร้างใหม่ทุกครั้งที่เปิด/ปิดชั้นข้อมูลหรือเปลี่ยนภาษา */
let legendCtl = null, legendOpen = false;
/* แถบเกณฑ์ฝนแบบ thaiwater: แถวช่วงตัวเลข 7 สี + ชื่อกลุ่มใต้แถบ (เฉพาะตอนเปิดชั้น "ฝน 24 ชม.") */
function rainLegendHTML(){
  const grps = [['rain_light',1],['rain_mod',2],['rain_heavy',3],['rain_vheavy',1]];
  return `<h4>${t('legRain')}</h4>
    <div class="rlg">${RAIN_BANDS.map(b=>`<span style="background:${b.color}">${b.range}</span>`).join('')}</div>
    <div class="rlg rlg-g">${grps.map(([k,n])=>`<span style="flex:${n}">${t(k)}</span>`).join('')}</div>`;
}
function buildLegend(){
  if(legendCtl) map.removeControl(legendCtl);
  legendCtl = L.control({position:'bottomright'});
  legendCtl.onAdd = () => {
    const d = L.DomUtil.create('div','legend'+(legendOpen?' open':''));
    d.innerHTML = `<div class="lg-body">
      <h4>${t('legWL')}</h4>
      ${['overflow','near','watch','high'].map(k=>`<div class="lg"><span class="sw" style="background:${WL_CLASSES[k].color}"></span>${wlLabel(k)} <span style="color:var(--ink-3);font-size:.9em">${WL_RANGE[k]}</span></div>`).join('')}
      ${map.hasLayer(gRain) ? rainLegendHTML() : ''}
      ${map.hasLayer(gJps) ? jpsLegendHTML() : ''}
      ${zoneLegendHTML()}
      ${onwrLegendHTML()}
      <h4>${t('legOther')}</h4></div>
      <button type="button" class="lg-tog" aria-expanded="${legendOpen}">${t('legBtn')}</button>`;
    const tog = d.querySelector('.lg-tog');
    tog.onclick = () => {
      legendOpen = !legendOpen;
      d.classList.toggle('open', legendOpen);
      tog.setAttribute('aria-expanded', legendOpen);
    };
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    return d;
  };
  legendCtl.addTo(map);
}

/* ---------- สถานะรวม ---------- */
let wlStations = [], rainSpots = [], damList = [], riskAreas = [];
let markersById = {};
/* สถานี ปภ. · โทรมาตร ชป. · อุทกวิทยา ชป. นับในแถบสรุป/รายการด้วย ให้ตัวเลขตรงกับหน้าแรกซึ่งนับทุกแหล่ง
   (เดิมนับแค่ wlStations จึงขึ้น "ล้นตลิ่ง 0" ทั้งที่หน้าแรกบอกว่ามีสถานี ปภ. ล้นตลิ่ง)
   เกณฑ์จาก FC.status ฟังก์ชันเดียวกับหน้าแรก ยกเว้น ปภ. ที่ใช้กติกาเดิม */
const extraWl = {ddpm:[], tele:[], hyd:[], ews:[]};   // ews = เฉพาะสถานีที่ ทน. ประกาศเตือน (ไม่มีตลิ่ง บอกว่าปกติไม่ได้)
const allWl = () => [...FC.withoutTele(wlStations, extraWl.tele), ...extraWl.ddpm, ...extraWl.tele, ...extraWl.hyd, ...ewsRows()];
const ewsRows = () => FC.ewsUse(extraWl.ews, [...wlStations, ...extraWl.hyd]);
const thDt = d => d && !isNaN(d) ? new Date(d.getTime() + 7*3600e3).toISOString().slice(0,16).replace('T',' ') : '';
function extraRow(src, tag, o){
  const {cur, bank} = o;
  // ปภ. ใช้กติกาเดิม: ถึงตลิ่ง = ล้นตลิ่ง ที่เหลือแบ่งตาม % ระดับ ÷ ตลิ่ง ไม่ดูระดับประกาศ
  const cls = src!=='ddpm' ? statusClass(o) : cur==null ? 'unknown' : bank!=null && cur >= bank ? 'overflow' : o.pct!=null ? wlClass(o.pct) : bank!=null ? 'normal' : 'unknown';
  return {...o, id:`${src}:${o.code}`, src, tag, msl:cur, cls, diff: bank!=null && cur!=null ? bank - cur : null};
}
const extraColor = (s, base) => isStale(s.dt, s.src) ? 'var(--ink-3)' : ['overflow','near','watch'].includes(s.cls) ? WL_CLASSES[s.cls].color : base;
let filterProv = 'นราธิวาส';
let filterClass = null;
let lastGraphReq = 0;
/* ================= โหลดข้อมูลทั้งหมด ================= */
/* แถบ "ข้อมูลไม่ครบ" ใต้หัวเว็บ แสดงทุกขนาดจอ (ข้อความใน #updated ถูกซ่อนบนมือถือ)
   แหล่งระดับน้ำดูจากค่าสดที่มีจริงด้วย FC.missingSources เหมือนหน้าแรก · ชั้นอื่นบอกชื่อที่โหลดไม่ได้ */
const lazyLayers = [['ฝน 24 ชม.',gRain,()=>loadRain()], ['เขื่อน',gDam,()=>loadDam()], ['CCTV',gCctv,()=>loadCctv()]];
lazyLayers.forEach(([,g,fn]) => g.on('add', () => { if(!loadingAll) fn().catch(()=>{}); }));   // เปิดชั้นแล้วค่อยขอ (มีแคชใช้แคช)
let failedLayers = [], firstLoadDone = false;
const missingSrc = () => { const p = a => a.filter(s => s.prov==='นราธิวาส');
  return FC.missingSources({tw:p(twWl), tele:p(extraWl.tele), hyd:p(extraWl.hyd)}); };
function renderSrcWarn(){
  const el = document.getElementById('srcWarn');
  if(!el || !firstLoadDone) return;
  const miss = missingSrc();
  const other = failedLayers.filter(n => !['ระดับน้ำ สสน.','ปภ.','โทรมาตร ชป.','อุทกวิทยา ชป.'].includes(n));
  // ขึ้นเฉพาะเมื่อขาดแหล่งระดับน้ำ · ชั้นอื่นโหลดไม่ได้อย่างเดียวบอกใน #updated ไม่งั้นแถบขึ้นตลอดจนคนเลิกอ่าน
  const html = miss.length ? `<b>ข้อมูลไม่ครบ</b> ไม่มีระดับน้ำล่าสุดจาก ${esc(miss.join(' · '))} จำนวนสถานีอาจต่ำกว่าจริง`
    + (other.length ? ` · ชั้นที่โหลดไม่ได้: ${esc(other.join(', '))}` : '') : '';
  if(el.innerHTML === html) return;
  el.innerHTML = html; el.hidden = !html;
  map.invalidateSize();   // แถบขึ้น/หายเปลี่ยนความสูงแผนที่
}
let loadingAll = false;
async function loadAll(){
  if(loadingAll) return;   // ตัวตั้งเวลา/กลับมาที่แอปชนกันระหว่างโหลด → ใช้รอบที่กำลังโหลดอยู่
  loadingAll = true;
  try{
    const btn = document.getElementById('btnRefresh');
    btn.classList.add('loading'); btn.disabled = true;
    document.getElementById('updated').textContent = t('loading');
    const jobs = [['ระดับน้ำ สสน.',loadWaterLevel], ['โทรมาตร ทน.',loadDwr], ['คลื่นพายุ',loadSea],
      // thaiwater จำกัดคำขอ: ฝน เขื่อน CCTV ขอเฉพาะเมื่อเปิดชั้นนั้นอยู่ (เปิดทีหลังดู lazyLayers)
      ...lazyLayers.filter(([,g]) => map.hasLayer(g)).map(([n,,fn]) => [n,fn]),
      ['ปภ.',loadDdpm], ['CCTV เทศบาล',loadViCam], ['โทรมาตร ชป.',loadTelerid], ['จุดเสี่ยงฉับพลัน',loadFlashFlood], ['เรดาร์ สทนช.',loadOnwrActive],
      ['อุทกวิทยา ชป.',loadHyd], ['เตือนภัย ทน.',loadEws], ['JPS มาเลเซีย',loadJps]];
    const results = await Promise.allSettled(jobs.map(([,fn]) => fn()));
    failedLayers = jobs.filter((_, i) => results[i].status==='rejected').map(([n]) => n);
    firstLoadDone = true;
    drawWL();      // โทรมาตร ชป. อาจมาทีหลัง thaiwater → ตัดสถานีที่ซ้ำออก
    renderHyd();   // thaiwater โหลดเสร็จทีหลังก็ตัดสถานีที่ซ้ำออก
    const fails = results.filter(r=>r.status==='rejected').length;
    const now = new Date().toLocaleString(locale(),{dateStyle:'medium', timeStyle:'short'});
    document.getElementById('updated').title = fails ? 'โหลดไม่ได้: ' + failedLayers.join(', ') : '';
    document.getElementById('updated').innerHTML =
      `${t('updated')} ${now}` + (fails ? `<br><span style="color:var(--st-watch)">${t('partial')} (${fails})</span>` : '');
    btn.classList.remove('loading'); btn.disabled = false;
  }finally{ loadingAll = false; }
}

/* ---------- 1) ระดับน้ำ ---------- */
async function loadWaterLevel(){
  const res = await Promise.allSettled(
    PROVINCES.map(p => fetchJSON(`${API}/public/waterlevel?province_code=${p.code}`))
  );
  const rows = [];
  res.forEach(r => { if(r.status==='fulfilled' && Array.isArray(r.value?.data)) rows.push(...r.value.data); });
  if(!rows.length) throw new Error('no wl data');

  twWl = rows.map(d => {
    const st = d.station || {};
    const lat = num(st.tele_station_lat), lon = num(st.tele_station_long);
    if(lat==null || lon==null) return null;
    // ตลิ่ง/% แบบเดียวกับหน้าแรก · สถานีโทรมาตร ชป. ส่ง min_bank = 0 เดิมจึงขึ้น "ล้นตลิ่ง" ผิดใน popup
    const bank = FC.validBank(st.min_bank, st.left_bank, st.right_bank), msl = num(d.waterlevel_msl);
    const pct = FC.fillPct({pct:num(d.storage_percent), msl, bank, ground:num(st.ground_level)});
    const gap = msl!=null && bank!=null ? bank - msl : null;
    return {
      id: 'wl'+(st.id ?? Math.random()),
      stationId: st.id,
      stationType: d.station_type || 'tele_waterlevel',
      name: thName(st.tele_station_name).trim(),
      code: st.tele_station_oldcode || '',
      river: d.river_name || thName(d.basin?.basin_name),
      amphoe: thName(d.geocode?.amphoe_name),
      prov: thName(d.geocode?.province_name),
      agency: thName(d.agency?.agency_shortname),
      dt: d.waterlevel_datetime || '',
      msl, prev: num(d.waterlevel_msl_previous), bank, sit: num(d.situation_level),
      diff: gap!=null ? Math.abs(gap) : null,
      diffText: gap==null ? '' : gap > 0 ? 'ต่ำกว่าตลิ่ง (ม.)' : gap < 0 ? 'ล้นตลิ่ง (ม.)' : 'เท่าระดับตลิ่ง',
      discharge: num(d.discharge),
      pct, cls: statusClass({code:st.tele_station_oldcode, cur:msl, bank, pct}), lat, lon
    };
  }).filter(Boolean);
  twWl = FC.dedupe(twWl);
  drawWL();
}

/* ชั้น "ระดับน้ำ" รวม 2 แหล่ง: thaiwater (สสน./ชป.) และโทรมาตร กรมทรัพยากรน้ำ (ทน.)
   เก็บชุดล่าสุดที่โหลดสำเร็จของแต่ละแหล่งแยกกัน แล้ววาดใหม่ทั้งชั้น · แหล่งไหนล่มก็ยังเห็นอีกแหล่ง */
let twWl = [], dwrWl = [];
function drawWL(){
  gWL.clearLayers(); markersById = {}; wlStations = [];
  [...FC.withoutTele(twWl, extraWl.tele), ...dwrWl].forEach(s => {
    const cls = s.cls, C = WL_CLASSES[cls];
    /* สถานีที่หยุดส่งข้อมูลเกิน 6 ชม. ต้องไม่แสดงเป็นหมุดแดงกะพริบเหมือนกำลังล้นตลิ่งจริง
       ใช้สีเทา ขนาดปกติ ไม่กะพริบ และดันลงไปอยู่ชั้นล่างสุดของหมุด */
    const stale = isStale(s.dt);
    const mColor = stale ? WL_CLASSES.unknown.color : C.color;
    const size = (!stale && WL_URGENT.has(cls)) ? 22 : 16;
    const m = L.marker([s.lat,s.lon], {icon: mkIcon('mk-wl', mColor, size, '', !stale && cls==='overflow'), zIndexOffset:(stale?0:(7-C.order))*100})
      .bindPopup(()=>wlPopup(s), {maxWidth:300});
    m._sid = s.id;
    m.addTo(gWL);
    markersById[s.id] = m;
    wlStations.push(s);
  });
  renderSidebar();
  if(typeof applyWlFilter==='function') applyWlFilter();
}

/* ---------- 1.1) โทรมาตร กรมทรัพยากรน้ำ (telemetry.dwr.go.th) ----------
   ครบทุกสถานีในนราธิวาส รายชื่อ/การแปลงค่า/ตัดค่าเซนเซอร์ผิดพลาดอยู่ใน js/dwr.js (ใช้ร่วมกับหน้าแรก) */
const DWR_API = 'https://telemetry.dwr.go.th/api';
const dwrDt = iso => iso ? thDt(new Date(iso)) : '';
async function loadDwr(){
  dwrWl = (await DWR.load()).filter(s => !PROV_SET.size || PROV_SET.has(s.prov)).map(s => {
    const gap = s.msl!=null && s.bank!=null ? s.bank - s.msl : null;
    return {...s, id:'dwr'+s.code, src:'dwr', agency:'ทน.', dt:thDt(s.dt), discharge:s.q,
      diff: gap!=null ? Math.abs(gap) : null,
      diffText: gap==null ? '' : gap > 0 ? 'ต่ำกว่าตลิ่ง (ม.)' : gap < 0 ? 'ล้นตลิ่ง (ม.)' : 'เท่าระดับตลิ่ง',
      graph: s.past.slice(-72), cam: s.cam ? {path:s.cam.path, at:dwrDt(s.cam.at)} : null,
      cls: statusClass({cur:s.msl, bank:s.bank, pct:s.pct, warn:s.warn})};
  });
  drawWL();
}
/* ภาพกล้องล่าสุดของสถานี ทน. · ระบบส่งภาพผ่าน POST เท่านั้น (ไม่มี URL ภาพตรง) → แปลงเป็น blob URL
   เก็บไว้ใช้ซ้ำต่อสถานีจนกว่าภาพจะเปลี่ยน (เปลี่ยนแล้วคืนหน่วยความจำของภาพเก่า)
   popup จองที่ภาพ 16:9 ไว้ตั้งแต่เปิด ไม่ให้ popup สูงขึ้นทีหลังจนหัว popup ล้นแผนที่ · โหลดไม่ได้ก็เอากรอบออก */
const dwrCam = {};
async function dwrLoadCam(s){
  const img = document.getElementById('cam-'+s.id);
  if(!img || !s.cam) return;
  const ctrl = new AbortController(), tm = setTimeout(()=>ctrl.abort(), 20000);
  try{
    let c = dwrCam[s.id];
    if(!c || c.path !== s.cam.path){
      const r = await fetch(`${DWR_API}/file/image/cctv`, {method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({path: s.cam.path}), signal: ctrl.signal});
      if(!r.ok || !(r.headers.get('content-type')||'').startsWith('image/')) throw new Error('no image');
      const url = URL.createObjectURL(await r.blob());
      if(c) URL.revokeObjectURL(c.url);
      c = dwrCam[s.id] = {path: s.cam.path, url};
    }
    img.src = c.url;
  }catch(err){
    img.closest('.dwr-cam')?.remove();
  }finally{ clearTimeout(tm); }
}

function trendArrow(s){
  if(s.msl==null || s.prev==null) return '';
  const d = s.msl - s.prev;
  if(d > 0.01)  return ` <span style="color:var(--st-danger)">${t('up')}</span>`;
  if(d < -0.01) return ` <span style="color:var(--st-normal)">${t('down')}</span>`;
  return ` <span style="color:var(--ink-3)">${t('steady')}</span>`;
}

function wlPopup(s){
  return `
  <div class="pp-title">${esc(s.name)} ${s.code?`(${esc(s.code)})`:''}</div>
  <div class="pp-sub">${esc(s.river||'')} · ${esc(s.amphoe)} · ${tProv(s.prov)} · ${esc(s.agency)}</div>
  <div class="pp-status"><span class="badge" style="background:${wlBadge(s).color};font-size:12px;padding:3px 14px">${wlBadge(s).text}</span></div>
  ${isStale(s.dt)?`<div class="pp-stale">${t('stale')}</div>`:''}
  ${s.note?`<div class="pp-stale">${esc(s.note)}</div>`:''}
  ${s.src==='dwr'&&s.msl==null?'<div class="pp-stale">สถานีนี้ไม่ส่งค่าระดับน้ำขณะนี้</div>':''}
  <dl class="pp-grid">
    <dt>${t('lv')}</dt><dd>${fmt(s.msl)}${trendArrow(s)}</dd>
    <dt>${t('bank')}</dt><dd>${fmt(s.bank)}</dd>
    <dt>${esc(s.diffText||t('diffbank'))}</dt><dd>${fmt(s.diff)}</dd>
    ${s.discharge!=null?`<dt>${t('flow')}</dt><dd>${fmt(s.discharge)}</dd>`:''}
    ${s.warn!=null?`<dt style="color:var(--st-watch)">${t('dwrWarn')}</dt><dd>${fmt(s.warn)}</dd>`:''}
    ${s.crit!=null?`<dt style="color:var(--st-danger)">${t('dwrCrit')}</dt><dd>${fmt(s.crit)}</dd>`:''}
    <dt>${t('time')}</dt><dd>${esc(s.dt)}</dd>
  </dl>
  ${s.cam?`<div class="dwr-cam">
    <img id="cam-${s.id}" alt="${t('dwrCam')} ${esc(s.code)}" style="display:block;width:100%;aspect-ratio:16/9;object-fit:contain;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:var(--card-2);margin:6px 0 0" onclick="if(this.src)window.open(this.src,'_blank')">
    <div style="font-size:10px;color:var(--ink-3)">${t('dwrCam')} ${esc(s.cam.at)}</div></div>`:''}
  <div class="sparkwrap">
    <canvas id="spark-${s.id}" width="260" height="82"></canvas>
    <div class="cap" id="sparkcap-${s.id}">${t('gload')}</div>
  </div>
  ${s.src==='dwr'
    ? `<a class="pp-link" href="https://telemetry.dwr.go.th/" target="_blank" rel="noopener">${t('dwrView')}</a>`
    : `<a class="pp-link" href="https://www.thaiwater.net/water/wl" target="_blank">${t('full')}</a>`}
  ${!/ชป|RID/.test(s.agency) ? '' : HYD_COORDS[s.code]   // สถานี X.* ไม่มีใน telerid อยู่ในระบบอุทกวิทยา (hyd-app)
    ? `<a class="pp-link" href="https://hyd-app.rid.go.th/hydro8h.html" target="_blank" rel="noopener">${t('hydView')}</a>`
    : `<a class="pp-link" href="https://telerid.rid.go.th/#/" target="_blank">${t('teleView')}</a>`}`;
}

/* ---------- กราฟย้อนหลังใน popup ---------- */
async function onPopupOpen(e){
  const sid = e.popup._source?._sid;
  const s = wlStations.find(x=>x.id===sid);
  if(!s) return;
  const cv = document.getElementById('spark-'+s.id);
  const cap = document.getElementById('sparkcap-'+s.id);
  if(!cv) return;
  // สถานี ทน.: กราฟมากับข้อมูลสถานีแล้ว วาดได้เลย · ภาพกล้องโหลดตอนเปิด popup
  if(s.src==='dwr'){
    drawSpark(cv, s.graph, s.bank);
    if(cap) cap.textContent = t('gcap');
    dwrLoadCam(s);
    return;
  }
  if(!s.stationId) return;
  const reqId = ++lastGraphReq;
  let arr = null, bank = s.bank, via = '';
  try{
    const end = new Date(), start = new Date(end.getTime()-3*86400000);
    const f = d => d.toISOString().slice(0,10);
    const g = await fetchJSON(`${API}/public/waterlevel_graph?station_type=${encodeURIComponent(s.stationType)}&station_id=${s.stationId}&start_date=${f(start)}&end_date=${f(end)}`);
    arr = (g?.data?.graph_data || []).map(p=>({t:p.datetime, v:num(p.value)}));
    bank = num(g?.data?.min_bank) ?? s.bank;
  }catch(err){ console.warn('waterlevel_graph', err); }
  // สสน. จำกัดคำขอ (429) / ล่ม / ไม่มีค่า → กราฟชุดเดียวกันจาก Longdo Water
  if(!arr || arr.filter(p=>p.v!=null).length < 2){
    try{ arr = await ThaiWater.history(s.stationId); via = ' · Longdo Water'; }
    catch(err){ console.warn('longdo history', err); }
  }
  if(reqId !== lastGraphReq) return;
  if(arr) drawSpark(cv, arr, bank);
  if(cap) cap.textContent = arr ? t('gcap') + via : t('gfail');
}
map.on('popupopen', onPopupOpen);

function drawSpark(cv, arr, bank){
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height, padL = 34, padB = 4, padT = 8;
  ctx.clearRect(0,0,W,H);
  const pts = arr.filter(p=>p.v!=null);
  if(pts.length < 2){ ctx.fillStyle='#94a3b8'; ctx.font='11px sans-serif'; ctx.fillText(t('gnone'), padL, H/2); return; }
  let vmin = Math.min(...pts.map(p=>p.v)), vmax = Math.max(...pts.map(p=>p.v));
  if(bank!=null){ vmin = Math.min(vmin, bank); vmax = Math.max(vmax, bank); }
  const range = (vmax-vmin) || 1; vmin -= range*0.08; vmax += range*0.08;
  const X = i => padL + (W-padL-4) * i/(arr.length-1);
  const Y = v => padT + (H-padT-padB-12) * (1 - (v-vmin)/(vmax-vmin));
  ctx.strokeStyle='#e2e8f0'; ctx.beginPath(); ctx.moveTo(padL,padT); ctx.lineTo(padL,H-padB-12); ctx.lineTo(W-4,H-padB-12); ctx.stroke();
  ctx.fillStyle='#64748b'; ctx.font='9px sans-serif';
  ctx.fillText(vmax.toFixed(1), 2, padT+8); ctx.fillText(vmin.toFixed(1), 2, H-padB-12);
  if(bank!=null && bank>=vmin && bank<=vmax){
    ctx.strokeStyle='#dc2626'; ctx.setLineDash([4,3]); ctx.beginPath();
    ctx.moveTo(padL, Y(bank)); ctx.lineTo(W-4, Y(bank)); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.strokeStyle='#0369a1'; ctx.lineWidth=1.6; ctx.beginPath();   // เส้นน้ำคงสีน้ำเงินตามความหมาย
  let started=false;
  arr.forEach((p,i)=>{
    if(p.v==null){ started=false; return; }
    if(!started){ ctx.moveTo(X(i),Y(p.v)); started=true; } else ctx.lineTo(X(i),Y(p.v));
  });
  ctx.stroke();
}
/* ---------- 2) ฝนสะสม 24 ชม. ---------- */
async function loadRain(){
  const res = await Promise.allSettled(
    PROVINCES.map(p => fetchJSON(`${API}/public/rain_24h?province_code=${p.code}`))
  );
  const rows = [];
  res.forEach(r => { if(r.status==='fulfilled' && Array.isArray(r.value?.data)) rows.push(...r.value.data); });
  gRain.clearLayers(); rainSpots = [];
  if(!rows.length) throw new Error('no rain data');
  const seen = new Set();
  rows.forEach(d => {
    const st = d.station || {};
    const lat = num(st.tele_station_lat), lon = num(st.tele_station_long);
    if(lat==null || lon==null) return;
    // เฉพาะสถานีในเขตจังหวัดนราธิวาส: รหัส/ชื่อจังหวัดจาก geocode ต้องตรง และพิกัดต้องอยู่ในกรอบจังหวัด
    const geo = d.geocode || {};
    const pvCode = String(geo.province_code ?? '').trim(), pvName = thName(geo.province_name).trim();
    const inProv = pvCode ? PROVINCES.some(p=>p.code===pvCode) : (!pvName || PROV_SET.has(pvName));
    if(!inProv || !inBbox(lat,lon)) return;
    const key = st.id ?? `${lat},${lon}`;
    if(seen.has(key)) return; seen.add(key);
    const mm = num(d.rain_24h);
    if(mm==null || mm<=0) return;   // ไม่แสดงสถานีที่ฝน 0 มม. (แบบเดียวกับ thaiwater)
    const B = rainBand(mm);
    const color = B.color;
    const label = t(B ? B.grp : 'rain_none');
    const spot = {mm, name:thName(st.tele_station_name), amphoe:thName(geo.amphoe_name), tambon:thName(geo.tumbon_name ?? geo.tambon_name), prov:pvName || PROVINCES[0].name, dt:d.rainfall_datetime||''};
    rainSpots.push(spot);
    // ฝนมากหมุดใหญ่และอยู่ชั้นบน · แสดงเฉพาะสถานีที่มีฝน > 0 มม.
    const size = mm>90 ? 28 : mm>35 ? 24 : 20;
    const ink = B && RAIN_BANDS.indexOf(B) < 4 ? '#1f2937' : '#fff';
    L.marker([lat,lon], {icon: dropIcon(color, size, mm>90, fmt(mm,1)), zIndexOffset: -150 + Math.round(Math.min(mm,100)),
                         title:`${spot.name} · ${fmt(mm,1)} มม.`})
      .bindPopup(()=>`
        <div class="pp-title">💧 ${esc(spot.name)}</div>
        <div class="pp-sub">${spot.tambon?`ต.${esc(spot.tambon)} · `:''}อ.${esc(spot.amphoe)} · ${tProv(spot.prov)} · ${esc(thName(d.agency?.agency_shortname))}</div>
        <div class="pp-status"><span class="badge" style="background:${color};color:${ink};font-size:12px;padding:3px 14px">${label}${B?` · ${B.range} มม.`:''}</span></div>
        <dl class="pp-grid">
          <dt>${t('rain24')}</dt><dd>${fmt(mm,1)} มม.</dd>
          <dt>${t('time')}</dt><dd>${esc(spot.dt)}</dd>
        </dl>
        <a class="pp-link" href="https://www.thaiwater.net/water/rain" target="_blank" rel="noopener">${t('rainFull')}</a>`, {maxWidth:280})
      .addTo(gRain);
  });
  const lbl = document.getElementById('tRain');
  if(lbl) lbl.textContent = `${t('lyRain')} (${rainSpots.length})`;
}

/* ---------- 3) เขื่อน / อ่างเก็บน้ำ ---------- */
const DAM_FALLBACK_COORDS = { 'บางลาง': [6.1608, 101.2724] };
async function loadDam(){
  const g = await fetchJSON(`${API}/analyst/dam`);
  gDam.clearLayers(); damList = [];
  const rows = [
    ...(Array.isArray(g?.data?.dam_hourly) ? g.data.dam_hourly : []),
    ...(Array.isArray(g?.data?.dam_medium) ? g.data.dam_medium : []),
    ...(Array.isArray(g?.data) ? g.data : [])
  ];
  if(!rows.length) throw new Error('no dam data');
  rows.forEach(d => {
    const meta = (d.dam && typeof d.dam==='object') ? d.dam : d;
    const geo = d.geocode || meta.geocode || {};
    const name = thName(meta.dam_name).trim();
    if(!name) return;
    const provCode = String(geo.province_code ?? '');
    let lat = num(meta.dam_lat ?? d.dam_lat), lon = num(meta.dam_long ?? meta.dam_lon ?? d.dam_long);
    const inArea = ['96'].includes(provCode)
      || PROV_SET.has(thName(geo.province_name))
      || Object.keys(DAM_FALLBACK_COORDS).some(k=>name.includes(k))
      || inBbox(lat,lon);
    if(!inArea) return;
    if(lat==null || lon==null){
      const k = Object.keys(DAM_FALLBACK_COORDS).find(k=>name.includes(k));
      if(!k) return;
      [lat,lon] = DAM_FALLBACK_COORDS[k];
    }
    const pct = num(d.dam_storage_percent);
    damList.push({name, pct});
    L.marker([lat,lon], {icon: mkIcon('mk-dam', damInfo(pct).color, 24, '▼', pct!=null&&pct>=100), zIndexOffset:200})
      .bindPopup(()=>{
        const D = damInfo(pct);
        return `
        <div class="pp-title">${esc(name)}</div>
        <div class="pp-sub">${tProv(thName(geo.province_name))||''} · ${esc(thName(d.agency?.agency_shortname))}</div>
        <div class="pp-status"><span class="badge" style="background:${D.color};font-size:12px;padding:3px 14px">${D.label}${pct!=null?` · ${fmt(pct,1)}${t('pctcap')}`:''}</span></div>
        <dl class="pp-grid">
          <dt>${t('storage')}</dt><dd>${fmt(num(d.dam_storage),1)}</dd>
          <dt>${t('inflow')}</dt><dd>${fmt(num(d.dam_inflow))}</dd>
          <dt>${t('outflow')}</dt><dd>${fmt(num(d.dam_released))}</dd>
          <dt>${t('damlv')}</dt><dd>${fmt(num(d.dam_level))}</dd>
          <dt>${t('damdate')}</dt><dd>${esc(d.dam_date||'')}</dd>
        </dl>
        <a class="pp-link" href="https://www.thaiwater.net/water/dam" target="_blank">${t('damfull')}</a>`;
      }, {maxWidth:290})
      .addTo(gDam);
  });
}

/* ---------- 4) ระดับน้ำทะเลชายฝั่ง ---------- */
async function loadSea(){
  const g = await fetchJSON('https://api.hii.or.th/tiservice/v1/ws/cEniGCuZcTBSa3xj4A8PY187BhpExTfE/model/stromsurge/station_info');
  gSea.clearLayers();
  const rows = g?.data?.station || [];
  if(!rows.length) throw new Error('no sea data');
  rows.forEach(d => {
    const lat = num(d.lat), lon = num(d.lon);
    if(!inBbox(lat,lon)) return;   // เฉพาะชายฝั่งนราธิวาส
    const warn = d.warning?.level === 1;
    const color = warn ? 'var(--st-danger)' : 'var(--data)';
    L.marker([lat,lon], {icon: mkIcon('mk-sea', color, 20, '~', warn), zIndexOffset:150})
      .bindPopup(()=>`
        <div class="pp-title">${esc(d.name_TH||d.name_EN)}</div>
        <div class="pp-sub">${t('seasrc')}</div>
        <div class="pp-status"><span class="badge" style="background:${color};font-size:12px;padding:3px 14px">${warn?t('seawarn'):t('seanormal')}</span></div>
        <dl class="pp-grid">
          <dt>${t('seamon')}</dt><dd>${fmt(num(d.monitoring))}</dd>
          <dt>${t('seamodel')}</dt><dd>${esc((d.warning?.date||'')+' '+(d.warning?.time||''))}</dd>
        </dl>
        <a class="pp-link" href="https://tiwrm.hii.or.th/thaiwater_l5/public/sealevel" target="_blank">${t('seafull')}</a>`, {maxWidth:280})
      .addTo(gSea);
  });
}

/* ---------- 5) CCTV (รวมจาก thaiwater.net + ลิงก์ portal ปภ./ชป.) ---------- */
async function loadCctv(){
  const g = await fetchJSON(`${API}/analyst/cctv`);
  gCctv.clearLayers();
  const rows = Array.isArray(g?.data) ? g.data : [];
  let count = 0;
  rows.forEach(d => {
    const lat = num(d.lat), lon = num(d.long ?? d.lng ?? d.lon);
    if(!inBbox(lat,lon)) return;
    count++;
    const title = thName(d.title) || d.title || 'CCTV';
    const url = d.cctv_url || d.url || '';
    L.marker([lat,lon], {icon: mkIcon('mk-cctv', '#7c3aed', 20, '📷', false), zIndexOffset:50})
      .bindPopup(()=>`
        <div class="pp-title">${esc(title)}</div>
        <div class="pp-sub">${esc(thName(d.agency?.agency_shortname) || thName(d.agency_name) || '')}</div>
        ${url?`<a class="pp-link" href="${esc(url)}" target="_blank">${t('cctvView')}</a>`:''}
        <div style="text-align:center;font-size:10.5px;color:var(--ink-3);margin-top:4px">${t('cctvNote')}
          <a href="https://cctv.disaster.go.th" target="_blank" style="color:var(--st-warn)">${t('cctvDdpm')}</a> ·
          <a href="https://telerid.rid.go.th/#/" target="_blank" style="color:var(--st-warn)">${t('cctvRid')}</a>
        </div>`, {maxWidth:280})
      .addTo(gCctv);
  });
  if(!count) throw new Error('no cctv in area');
}

/* ---------- 6.4) สถานี CCTV ปภ. (cctv.disaster.go.th) ----------
   ดึงสดจาก ArcGIS FeatureServer ของ ปภ. (gis-portal.disaster.go.th · เปิด CORS สาธารณะ)
   ได้ทั้งพิกัด ระดับน้ำปัจจุบัน สถานะ และสถานะกล้อง / ถ้าดึงไม่ได้ ใช้พิกัดสำรองที่ฝังไว้ */
/* ---- ภาพกล้อง ปภ. (live snapshot) ผ่าน Cloudflare Worker proxy (แก้ CORS ของ cctv.disaster.go.th/api/v1) ----
   ใส่ URL ของ Worker ที่ deploy แล้ว เช่น 'https://ddpm-proxy.xxxx.workers.dev'
   เว้นว่าง '' = ปิดฟีเจอร์ภาพ (popup แสดงข้อมูล+ลิงก์เหมือนเดิม ไม่มี error) */
const DDPM_PROXY = 'https://ddpm-proxy.newusmanwaji.workers.dev';
/* รายชื่อ+ระดับน้ำ+ตลิ่ง จาก <proxy>/stations ชุดเดียวกับหน้าแรก (ArcGIS ของ ปภ. ค้างตั้งแต่ ส.ค. 2569 และไม่มีระดับตลิ่ง) */
const DDPM_PROV_CODE = ['96','95','94'];   // นราธิวาส · ยะลา · ปัตตานี (สองจังหวัดหลังเฉพาะรหัสใน DDPM_EXTRA)
const DDPM_PROV = {'ปภ.จ.นราธิวาส':'นราธิวาส'};
/* สถานี ปภ. จังหวัดข้างเคียงที่ให้แสดงด้วย (แม่น้ำสายบุรี ต้นน้ำ→ปลายน้ำ) · เพิ่ม/ลบรหัสได้ที่นี่ที่เดียว
   ใช้ทั้งข้อมูลสดและพิกัดสำรอง · {รหัสสถานี: จังหวัด} */
const DDPM_EXTRA = {YLA09:'ยะลา', YLA10:'ยะลา', PTN08:'ปัตตานี', PTN09:'ปัตตานี', PTN10:'ปัตตานี'};
const ddpmProvOf = (agency, code) => DDPM_PROV[agency] || DDPM_EXTRA[String(code||'').trim()] || null;
/* พิกัดสำรอง (snapshot 3 ก.ค. 2569 จากระบบจริง): [code, name, lat, lon, province] */
const DDPM_STATIONS = [
["NWT01","สะพานข้ามคลอง บ้านปาหนัน ม.4",6.123371,101.510153,"นราธิวาส"],
["NWT02","สะพานข้ามคลองบากง",6.320532,101.508641,"นราธิวาส"],
["NWT03","สะพานกอตอ คลองกอตอ",6.626067,101.62946,"นราธิวาส"],
["NWT04","สะพานข้ามคลองแตแร",6.171484,101.70552,"นราธิวาส"],
["NWT05","สะพานข้ามคลองกูตง",6.222324,101.722414,"นราธิวาส"],
["NWT06","ท่าเรือ(เก่า) ยะกัง 2",6.404825,101.826168,"นราธิวาส"],
["NWT07","ริมแม่น้ำโกลก ท้ายตลาดบูเก๊ะตา",5.83811,101.891466,"นราธิวาส"],
["NWT08","สะพานข้ามคลองอัยบือเลาะ",5.926639,101.883841,"นราธิวาส"],
["NWT09","ริมแม่น้ำโกลก ท่าประปา",6.019205,101.970785,"นราธิวาส"],
["NWT10","สะพานชลประทานมูโนะ",6.074282,102.039744,"นราธิวาส"],
["PTN01","สะพานข้ามแม่น้ำปัตตานี",6.715608,101.285362,"ปัตตานี"],
["PTN02","สะพานบ้านเปี๊ยะ",6.717286,101.262627,"ปัตตานี"],
["PTN03","สะพานข้ามคลองตุยง",6.780583,101.208183,"ปัตตานี"],
["PTN04","สะพานข้ามปากน้ำคลองสายหมอ",6.863561,101.172829,"ปัตตานี"],
["PTN05","สะพานบ้านกูนิง",6.799721,101.252487,"ปัตตานี"],
["PTN06","สถานีสูบน้ำดิบ กปภ.ปัตตานี",6.853328,101.251152,"ปัตตานี"],
["PTN07","แม่น้ำปัตตานี หอนาฬิกาสามวัฒนธรรม",6.867902,101.253166,"ปัตตานี"],
["PTN08","แม่น้ำสายบุรี สะพานข้ามแม่น้ำ ถนน2026",6.595888,101.531731,"ปัตตานี"],
["PTN09","แม่น้ำสายบุรี ใกล้โรงเรียนบ้านละอาร์",6.646486,101.571754,"ปัตตานี"],
["PTN10","แม่น้ำสายบุรี สะพานตะบิ้ง",6.700757,101.608147,"ปัตตานี"],
["STN01","คลองละงู สะพานร้อยเมตร",6.994978,99.88628,"สตูล"],
["STN02","สะพานข้ามคลองละงู ถนน404",6.885812,99.80442,"สตูล"],
["STN03","สะพานข้ามคลองละงู",6.875986,99.78246,"สตูล"],
["STN04","โครงการฝายคลองท่าแพ ดุสน",6.826281,100.0293,"สตูล"],
["STN05","สะพานข้ามคลองท่าแพ หมู่ 3",6.802582,99.96393,"สตูล"],
["STN06","สะพานข้ามคลองโทน",6.855665,100.1502,"สตูล"],
["STN07","ฝายชลประทาน ดุสน",6.803597,100.0968,"สตูล"],
["STN08","สะพานเคียน",6.793254,100.072697,"สตูล"],
["STN09","สะพานข้ามคลองฉลุง ใกล้โรงเรียน",6.720299,100.063904,"สตูล"],
["STN10","สะพานข้ามคลองตาลีไกล",6.632142,100.060978,"สตูล"],
["YLA01","สะพานข้ามคลองเบตง",5.772517,101.09375,"ยะลา"],
["YLA02","แม่น้ำปัตตานี ทต.เขื่อนบางลาง",6.161274,101.275597,"ยะลา"],
["YLA03","สะพานยีลาปัน (สะพานเหล็ก)",6.27842,101.28981,"ยะลา"],
["YLA04","สะพานข้ามแม่น้ำปัตตานี",6.411693,101.276962,"ยะลา"],
["YLA05","สะพานข้ามคลองปะแต",6.412775,101.138679,"ยะลา"],
["YLA06","คลองละแอ ริมถนนหน้า ชคต.ละแอ",6.473238,101.163567,"ยะลา"],
["YLA07","แม่น้ำปัตตานี ทต.ท่าสาป",6.542121,101.252167,"ยะลา"],
["YLA08","สะพานข้ามคลองลำดา",6.58688,101.276077,"ยะลา"],
["YLA09","สะพานเฉลิมพระเกียรติ",6.44175,101.465195,"ยะลา"],
["YLA10","สะพานมิตรภาพท่าธง-เกะรอ แม่น้ำสายบุรี",6.549634,101.486618,"ยะลา"]
];
/* waterLevelStatus เทียบเกณฑ์รายสถานีของ ปภ. (ชื่อระดับเดียวกับหน้าแรก) · ไม่ดูตลิ่ง: NWT07 เคยล้นตลิ่งขณะสถานะยังเป็น 1
   จึงใช้สีจากระดับเทียบตลิ่ง (extraRow) ส่วนสถานะ ปภ. แสดงเป็นข้อมูลประกอบใน popup */
const DDPM_LV = {1:'ปกติ', 2:'เฝ้าระวัง', 3:'เตรียมรับมือ', 4:'อพยพ', 5:'ต้องอพยพ'};
function ddpmMarker(row){
  // row: extraRow ของ ปภ. หรือพิกัดสำรอง {code,name,lat,lon,prov} (ไม่มีค่าระดับน้ำ)
  const live = row.cur != null;
  const color = live ? extraColor(row, WL_CLASSES[row.cls].color) : 'var(--ink-3)';
  const blink = live && !isStale(row.dt, row.src) && row.cls==='overflow';
  const m = L.marker([row.lat,row.lon], {icon: mkIcon('mk-ddpm', color, 20, '📹', blink), zIndexOffset:120})
    .bindPopup(()=>{
      const B = live ? wlBadge(row, 0, ' ') : null;
      return `
      <div class="pp-title">${esc(row.name)} (${esc(row.code)})</div>
      <div class="pp-sub">${tProv(row.prov)} · ${t('ddpmSrc')}</div>
      <div class="ddpm-snap" id="snap-${esc(row.code)}" style="margin:6px 0"></div>
      ${B?`<div class="pp-status"><span class="badge" style="background:${B.color};font-size:12px;padding:3px 14px">${B.text} · ${fmt(row.cur)} m</span></div>`:''}
      <dl class="pp-grid">
        <dt>${t('ddpmCoord')}</dt><dd>${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}</dd>
        ${live?`<dt>${t('ddpmWL')}</dt><dd>${fmt(row.cur)}</dd>`:''}
        ${row.bank!=null?`<dt style="color:var(--st-danger)">ระดับตลิ่ง</dt><dd>${fmt(row.bank)} ม.</dd>`:''}
        ${row.diff!=null?`<dt>${row.diff>=0?'ต่ำกว่าตลิ่ง':'สูงกว่าตลิ่ง'}</dt><dd>${fmt(Math.abs(row.diff))} ม.</dd>`:''}
        ${DDPM_LV[row.lvNum]?`<dt>สถานะ ปภ.</dt><dd>${DDPM_LV[row.lvNum]}</dd>`:''}
        ${row.tel?`<dt>${t('ddpmTel')}</dt><dd>${esc(row.tel)}</dd>`:''}
        ${row.updated?`<dt>${t('time')}</dt><dd>${row.updated.toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'})}</dd>`:''}
      </dl>
      <a class="pp-link" href="https://cctv.disaster.go.th/stations/${esc(row.code)}" target="_blank" rel="noopener">ผลวิเคราะห์</a>`;
    }, {maxWidth:300});
  m.on('popupopen', ev=>loadDdpmSnapshot(row, ev.popup));
  m.addTo(gDdpm);
  return m;
}
/* ภาพกล้อง ปภ. ในหน้าต่าง popup
   ข้อมูลสถานี: GET <proxy>/stations/{code} (ผ่าน DDPM_PROXY แก้ CORS)
   ภาพ: ตั้งแต่ ต.ค. 2569 ปภ. เลิกเก็บไฟล์ snapshot (histories[0].snapshotPath = "no_image") กล้องเป็น go2rtc
   เว็บ ปภ. เองดึงภาพสดจาก /api/webrtc/public-frame.jpeg?src=<ชื่อกล้อง เช่น NWT02-01> → ใช้แบบเดียวกัน
   (โหลดใน <img> ตรง ๆ ได้ ไม่ติด CORS) · ถ้าสถานีไม่มีรายชื่อกล้องแต่ยังมีไฟล์ snapshot ใช้ไฟล์นั้นแทน
   histories[].timeStamp ของ ปภ. เป็นเวลา UTC ที่ไม่มีโซน (ต่างจาก updatedAt ซึ่งเป็นเวลาไทย) */
const DDPM_LIVE_FRAME = 'https://cctv.disaster.go.th/api/webrtc/public-frame.jpeg?src=';
const ddpmUtc = s => s ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : String(s)+'Z') : null;
async function loadDdpmSnapshot(row, popup){
  const el = document.getElementById('snap-'+row.code);
  if(!el) return;
  if(!DDPM_PROXY){ el.innerHTML=''; return; }
  const base = DDPM_PROXY.replace(/\/+$/,'');
  el.innerHTML = '<div style="font-size:11px;color:var(--ink-3)">กำลังโหลดภาพกล้อง…</div>';
  // กราฟระดับน้ำรายชั่วโมง 24 ชม. (endpoint เดียวกับที่หน้าแรกใช้ดูทิศทางน้ำ) · โหลดพร้อมข้อมูลสถานี
  const graphP = fetch(base+'/water-level/graph?stationCode='+encodeURIComponent(row.code)+'&type=hour&isSimulatorMode=false', {cache:'no-store'})
    .then(r=>r.ok ? r.json() : null).catch(()=>null);
  try{
    const j = await fetch(base+'/stations/'+encodeURIComponent(row.code), {cache:'no-store'}).then(r=>r.json());
    const d = j.data||j;
    const graph = ddpmWLChart(await graphP, d);
    const h0 = (d.histories||d.history||[])[0];
    const bank = (d.riverBankLevel!=null ? d.riverBankLevel : d.dpmRiverBankLevel);
    const cur  = (d.currentWaterLevel!=null ? d.currentWaterLevel : (h0 && h0.level));
    const cams = (Array.isArray(d.cameras) ? d.cameras : []).filter(c=>c && c.name && !c.deletedAt)
      .sort((a,b)=>String(a.name).localeCompare(String(b.name)));
    const snap = h0 && h0.snapshotPath && h0.snapshotPath!=='no_image' ? String(h0.snapshotPath).replace(/^\/+/,'') : '';
    const t = Date.now();
    const urls = cams.length ? cams.map(c => DDPM_LIVE_FRAME+encodeURIComponent(c.name)+'&t='+t)   // ภาพสดรายกล้อง
               : snap ? [base+'/'+snap] : [];
    if(!urls.length){ el.innerHTML = '<div style="font-size:11px;color:var(--ink-3)">สถานีนี้ไม่มีกล้องที่เปิดให้ดูภาพ</div>'+graph; ddpmPopupFit(popup); return; }
    const fmtT = dt => dt ? dt.toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}) : '';
    const lvAt = ddpmUtc(h0 && h0.timeStamp);
    const oldLv = lvAt && (Date.now() - lvAt) > 3600e3;
    const off = h0 && (h0.isOnline===false || h0.isOnline===0);
    const info = (cams.length ? 'ภาพสด '+esc(fmtT(new Date(t))) : 'ภาพล่าสุด '+esc(fmtT(lvAt)))
      + (cur!=null  ? ' · ระดับน้ำ '+fmt(cur)+' ม.'+(lvAt && cams.length ? ' (วัด '+esc(lvAt.toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit'}))+')' : '') : '')
      + (oldLv ? ' <b style="color:var(--st-watch)">(ค่าเก่า)</b>' : '')
      + (bank!=null ? ' · ตลิ่ง '+fmt(bank)+' ม.' : '')
      + (off ? ' · ⚠️ กล้องออฟไลน์' : '');
    // จองพื้นที่ภาพ 16:9 ไว้ก่อน (ภาพกล้อง 1280×720) popup จะได้ไม่กระโดดตอนภาพโหลดเสร็จ
    const st = 'width:100%;aspect-ratio:16/9;object-fit:contain;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:var(--card-2)';
    const tabs = urls.length>=2
      ? '<div class="ddpm-tabs">'+urls.map((u,i)=>'<button type="button" class="ddpm-tab'+(i?'':' on')+'" onclick="ddpmCam(this,\''+esc(u)+'\')">กล้อง '+(i+1)+'</button>').join('')+'</div>'
      : '';
    el.innerHTML = '<div class="ddpm-cams">'+tabs
      + '<img class="ddpm-img" src="'+esc(urls[0])+'" data-alt="'+(urls[1]?esc(urls[1]):'')+'" data-code="'+esc(row.code)+'" alt="ภาพกล้อง '+esc(row.code)+'" style="'+st+'" onerror="ddpmImgErr(this)" onclick="window.open(this.src,\'_blank\')">'
      + '<div style="font-size:10.5px;color:var(--ink-3);margin-top:3px">'+info+'</div></div>'
      + graph;
    ddpmPopupFit(popup);
  }catch(e){ el.innerHTML = '<div style="font-size:11px;color:var(--st-danger)">โหลดภาพไม่สำเร็จ · ตรวจสอบว่าตั้งค่า DDPM_PROXY ถูกต้อง</div>'; }
}
/* popup สูงขึ้นหลังใส่ภาพ+กราฟ → ถ้าล้นขอบบนแผนที่ เลื่อนแผนที่ลงให้เห็นทั้งหมด
   (ห้ามใช้ popup.update(): จะเรียกฟังก์ชันเนื้อหาใหม่ ทำให้ภาพ/กราฟที่เพิ่งใส่หายไป) */
function ddpmPopupFit(popup){
  // รอ autoPan ของ Leaflet (0.25 วิ) ให้จบก่อน ไม่งั้นแอนิเมชันของมันจะดึงแผนที่กลับไปตำแหน่งเดิม
  setTimeout(()=>{
    const pe = popup?.getElement?.(); if(!pe || !popup.isOpen()) return;
    const over = (map.getContainer().getBoundingClientRect().top + 10) - pe.getBoundingClientRect().top;
    if(over > 0) map.panBy([0, -over]);
  }, 350);
}
/* กราฟระดับน้ำ 24 ชม. (รายชั่วโมง) ของสถานี ปภ. · แถบสีตามเกณฑ์ของสถานีแบบเดียวกับเว็บ ปภ. (โหมดสาธารณะ):
   เขียว = ต่ำกว่าเกณฑ์เตรียมพร้อม (high) · เหลือง = high ถึงวิกฤต (critical) · แดง = ตั้งแต่วิกฤต · เส้นประ = ระดับตลิ่ง
   ชี้/แตะบนกราฟเพื่อดูค่ารายชั่วโมง · มีตารางค่ารายชั่วโมงให้กางดู */
function ddpmWLChart(g, d){
  const gd = g?.data ?? g;
  const labels = (gd?.labels||[]).map(x=>String(x).replace(/[\u200b\s]+/g,''));
  const raw = gd?.datasets?.[0]?.data || [];
  const n = raw.length;
  const pts = raw.map((p,i)=>({i, y:num(p && typeof p==='object' ? p.y : p), t:labels[i]||''})).filter(p=>p.y!=null);
  if(n<2 || pts.length<2) return '';
  const th = d?.waterThreshold || {};
  const high = num(th.highLevelThreshold), crit = num(th.criticalLevelThreshold);
  const bank = num(d?.riverBankLevel ?? d?.dpmRiverBankLevel);
  const ys = pts.map(p=>p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if(bank!=null && bank>0) hi = Math.max(hi, bank);
  if(crit!=null && crit>0) hi = Math.max(hi, crit);
  const pad = Math.max((hi-lo)*0.08, 0.15); lo -= pad; hi += pad;
  const W=284, H=124, pl=34, pr=8, pt=10, pb=16;
  const X = i => pl + (W-pl-pr)*(i/(n-1));
  const Y = y => pt + (H-pt-pb)*(1-(y-lo)/(hi-lo));
  const band = (a,b,c) => { const top=Math.min(b,hi), bot=Math.max(a,lo); return top>bot ? `<rect x="${pl}" y="${Y(top).toFixed(1)}" width="${W-pl-pr}" height="${(Y(bot)-Y(top)).toFixed(1)}" fill="${c}"/>` : ''; };
  const zones = high>0 && crit>high
    ? band(lo,high,'var(--st-normal-wash)') + band(high,crit,'var(--st-watch-wash)') + band(crit,hi,'var(--st-danger-wash)') : '';
  const bankLine = bank!=null && bank>0 && bank<=hi
    ? `<line x1="${pl}" y1="${Y(bank).toFixed(1)}" x2="${W-pr}" y2="${Y(bank).toFixed(1)}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4"/>`
      + `<text x="${W-pr-2}" y="${(Y(bank)-3).toFixed(1)}" font-size="9" font-weight="600" fill="var(--ink)" text-anchor="end" stroke="var(--card)" stroke-width="3" paint-order="stroke">ตลิ่ง ${bank.toFixed(2)} ม.</text>` : '';
  const line = pts.map((p,k)=>`${k?'L':'M'}${X(p.i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const last = pts[pts.length-1], first = pts[0];
  const yt = v => `<text x="${pl-4}" y="${(Y(v)+3).toFixed(1)}" font-size="9" fill="var(--ink-3)" text-anchor="end">${v.toFixed(1)}</text>`;
  const xt = (i,anchor) => labels[i] ? `<text x="${X(i).toFixed(1)}" y="${H-3}" font-size="9" fill="var(--ink-3)" text-anchor="${anchor}">${esc(labels[i])}</text>` : '';
  const hov = JSON.stringify(pts.map(p=>[+X(p.i).toFixed(1), +Y(p.y).toFixed(1), p.t, p.y.toFixed(2)]));
  const ch = last.y - first.y;
  const chTxt = Math.abs(ch) < 0.005 ? 'ทรงตัวใน 24 ชม.' : (ch>0?'▲ ขึ้น ':'▼ ลด ')+Math.abs(ch).toFixed(2)+' ม. ใน 24 ชม.';
  const sw = c => `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${c};border:1px solid var(--line-mid);vertical-align:-1px;margin-right:3px"></span>`;
  const key = high>0 && crit>high
    ? `<div style="font-size:10px;color:var(--ink-3);margin-top:3px;line-height:1.6">${sw('var(--st-normal-wash)')}ปกติ–เฝ้าระวัง &lt;${high.toFixed(2)} &nbsp;${sw('var(--st-watch-wash)')}เตรียมพร้อม–อพยพ &nbsp;${sw('var(--st-danger-wash)')}ต้องอพยพ ≥${crit.toFixed(2)}</div>` : '';
  const rows = pts.slice().reverse().map(p=>`<tr><td style="padding:1px 8px 1px 0">${esc(p.t)}</td><td style="text-align:right">${p.y.toFixed(2)}</td></tr>`).join('');
  return `<div style="font-size:11px;color:var(--ink-2);margin:8px 0 2px">ระดับน้ำ 24 ชม. <b>${last.y.toFixed(2)} ม.</b> · ${chTxt}</div>
  <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟระดับน้ำรายชั่วโมง 24 ชั่วโมง ล่าสุด ${last.y.toFixed(2)} เมตร" data-p="${esc(hov)}"
       onpointermove="ddpmChartHover(event,this)" onpointerdown="ddpmChartHover(event,this)" onpointerleave="ddpmChartLeave(this)"
       style="width:100%;display:block;background:var(--card);border:1px solid var(--line);border-radius:6px;touch-action:pan-y">
    ${zones}${bankLine}
    <path d="${line}" fill="none" stroke="var(--data)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(last.i).toFixed(1)}" cy="${Y(last.y).toFixed(1)}" r="4" fill="var(--data)" stroke="var(--card)" stroke-width="2"/>
    ${yt(hi-pad)}${yt(lo+pad)}${xt(0,'start')}${xt(Math.floor((n-1)/2),'middle')}${xt(n-1,'end')}
    <g class="hv" style="display:none;pointer-events:none">
      <line y1="${pt}" y2="${H-pb}" stroke="var(--ink-3)" stroke-width="1"/>
      <circle r="4" fill="var(--card)" stroke="var(--data)" stroke-width="2"/>
      <text y="${pt+9}" font-size="10" font-weight="600" fill="var(--ink)" stroke="var(--card)" stroke-width="3" paint-order="stroke"></text>
    </g>
  </svg>${key}
  <details style="font-size:10.5px;color:var(--ink-2);margin-top:2px"><summary style="cursor:pointer;color:var(--ink-3)">ตารางค่ารายชั่วโมง (ม.)</summary>
    <div style="max-height:120px;overflow:auto"><table style="border-collapse:collapse;font-variant-numeric:tabular-nums">${rows}</table></div></details>`;
}
/* ชี้/แตะบนกราฟ ปภ. → เส้นแนวตั้ง + จุด + ป้ายเวลา·ค่า ของชั่วโมงที่ใกล้ที่สุด */
function ddpmChartHover(ev, svg){
  let p; try{ p = JSON.parse(svg.dataset.p||'[]'); }catch(e){ return; }
  if(!p.length || !svg.getScreenCTM) return;
  const sp = svg.createSVGPoint(); sp.x = ev.clientX; sp.y = ev.clientY;
  const x = sp.matrixTransform(svg.getScreenCTM().inverse()).x;
  let b = p[0]; for(const q of p) if(Math.abs(q[0]-x) < Math.abs(b[0]-x)) b = q;
  const g = svg.querySelector('.hv'); if(!g) return;
  g.style.display = '';
  const ln = g.querySelector('line'); ln.setAttribute('x1', b[0]); ln.setAttribute('x2', b[0]);
  const c = g.querySelector('circle'); c.setAttribute('cx', b[0]); c.setAttribute('cy', b[1]);
  const t = g.querySelector('text'); t.textContent = `${b[2]} น.  ${b[3]} ม.`;
  const vbW = svg.viewBox.baseVal.width;
  const left = b[0] > vbW/2;
  // ป้ายอยู่เหนือจุดที่ชี้ (ไม่ไปทับเส้นตลิ่ง/ป้ายตลิ่งที่ขอบบน) · จุดอยู่สูงมากจึงย้ายไปใต้จุด
  const ly = b[1] - 9 < 20 ? b[1] + 16 : b[1] - 9;
  t.setAttribute('x', left ? b[0]-6 : b[0]+6); t.setAttribute('y', ly); t.setAttribute('text-anchor', left ? 'end' : 'start');
}
function ddpmChartLeave(svg){ const g = svg.querySelector('.hv'); if(g) g.style.display = 'none'; }
/* ภาพโหลดไม่ขึ้น (กล้องไม่ส่งภาพ / ไฟล์ไม่มีแล้ว) → ลองอีกกล้องก่อน แล้วจึงแจ้งพร้อมลิงก์ดูที่เว็บ ปภ. */
function ddpmImgErr(img){
  const alt = img.dataset.alt;
  if(alt && !img.dataset.triedAlt){ img.dataset.triedAlt = '1'; img.src = alt; return; }
  const code = img.dataset.code || (img.closest('[id^="snap-"]')?.id || '').replace(/^snap-/, '');
  const box = document.createElement('div');
  box.className = 'ddpm-img';
  box.style.cssText = 'font-size:11.5px;color:var(--st-watch);background:var(--card-2);border-radius:8px;padding:8px 10px';
  box.innerHTML = 'ภาพจากกล้องนี้ยังไม่พร้อมใช้งานขณะนี้ (กล้องไม่ส่งภาพ)'
    + (code ? ' · <a href="https://cctv.disaster.go.th/stations/'+encodeURIComponent(code)+'" target="_blank" rel="noopener">ดูที่ cctv.disaster.go.th ↗</a>' : '');
  img.replaceWith(box);
}
/* สลับกล้องในภาพ popup */
function ddpmCam(btn, url){
  const w = btn.closest('.ddpm-cams'); if(!w) return;
  let img = w.querySelector('.ddpm-img');
  if(img && img.tagName !== 'IMG'){   // เคยโหลดไม่ขึ้นจนกลายเป็นข้อความ → ใส่ภาพกลับมาลองใหม่
    const n = document.createElement('img'); n.className = 'ddpm-img'; n.style.cssText = 'width:100%;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:var(--card-2)';
    n.onclick = () => window.open(n.src, '_blank'); img.replaceWith(n); img = n;
  }
  if(img){ img.dataset.alt = ''; img.dataset.triedAlt = ''; img.onerror = () => ddpmImgErr(img); img.src = url; }
  w.querySelectorAll('.ddpm-tab').forEach(b=>b.classList.toggle('on', b===btn));
}
/* pre = ชุดนราธิวาสจาก home-proxy (pollDdpm) · จังหวัดอื่นใน DDPM_PROV_CODE ใช้ชุดจากรอบเต็มล่าสุด (loadAll ทุก 10 นาที)
   รอบเต็มดึงจังหวัดไหนไม่ได้ คงแถวชุดเดิมของจังหวัดนั้น (มีเวลาวัดของตัวเอง ป้ายค่าเก่าขึ้นเองถ้าเก่าเกิน) */
const ddpmRaw = {};   // provCode → แถวดิบของรอบล่าสุดที่ดึงได้
async function loadDdpm(pre){
  try{
    if(pre) ddpmRaw[DDPM_PROV_CODE[0]] = pre.data;
    else{
      const res = await Promise.allSettled(DDPM_PROV_CODE.map(c => fetchJSON(`${DDPM_PROXY}/stations?provCode=${c}&limit=100`, 20000)));
      res.forEach((r, i) => { if(r.status==='fulfilled' && Array.isArray(r.value?.data)) ddpmRaw[DDPM_PROV_CODE[i]] = r.value.data; });
    }
    gDdpm.clearLayers();
    const rows = Object.values(ddpmRaw).flat()
      .filter(d => d.isActive!==0 && !d.deletedAt && ddpmProvOf(d.agency, d.code) && num(d.latitude)!=null && num(d.longitude)!=null);
    if(!rows.length) throw new Error('empty');
    extraWl.ddpm = rows.map(d => {
      // updatedAt ของ ปภ. เป็นเวลาไทยไม่มีโซน (แบบเดียวกับหน้าแรก)
      const updated = d.updatedAt ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(d.updatedAt) ? d.updatedAt : d.updatedAt+'+07:00') : null;
      const cur = num(d.currentWaterLevel), bank = num(d.riverBankLevel);
      const row = extraRow('ddpm', 'ปภ.', {
        code:String(d.code).trim(), name:String(d.name||'').trim(), lat:num(d.latitude), lon:num(d.longitude),
        prov:ddpmProvOf(d.agency, d.code), amphoe:d.amphoeName||'', river:d.basin && d.basin!=='-' ? d.basin : '',
        cur, bank, pct: cur!=null && bank > 0 ? cur / bank * 100 : null,
        lvNum:d.waterLevelStatus, tel:d.telephone||'', updated, dt:thDt(updated)});
      row.marker = ddpmMarker(row);
      return row;
    });
  }catch(e){
    if(pre) return;   // รอบเช็กถี่ใช้ชุดนี้ไม่ได้ → คงหมุดชุดเดิม
    // ดึงสดไม่ได้ → ใช้พิกัดสำรอง (ไม่มีค่าระดับน้ำ)
    gDdpm.clearLayers();
    extraWl.ddpm = [];
    DDPM_STATIONS.filter(r => PROV_SET.has(r[4]) || DDPM_EXTRA[r[0]])
      .forEach(r => ddpmMarker({code:r[0], name:r[1], lat:r[2], lon:r[3], prov:r[4]}));
  }
  renderSidebar();
}
function openDdpm(){
  const f = document.getElementById('ddpmFrame');
  if(!f.src) f.src = 'https://cctv.disaster.go.th';   // โหลดเมื่อเปิดครั้งแรกเท่านั้น
  document.getElementById('ddpmModal').classList.add('show');
}

/* ---------- 6.45) CCTV เทศบาลเมืองนราธิวาส (ภาพนิ่งจาก VI MonitorPlus) ----------
   กล้องอยู่ IP ภายในของเทศบาล เว็บดึงตรงไม่ได้ · vi-cam/run.bat บนคอมที่เปิด VI MonitorPlus ค้างไว้
   จับภาพทุก 1 ชม. ส่งขึ้นสาขา vicam (ดู vi-cam/README.md) · ภาพเกิน 2 ชม. = คอมปิด/VI หลุด แสดงพร้อมป้ายภาพเก่า */
const VICAM = 'https://raw.githubusercontent.com/usmanwaji/waterchaidantai/vicam';
async function loadViCam(){
  let j;
  try{ j = await fetchJSON(`${VICAM}/cams.json?t=${Math.floor(Date.now()/60000)}`, 15000); }
  catch(e){ return; }   // ยังไม่มีสาขา vicam / โหลดไม่ได้ → คงหมุดเดิมไว้ ไม่นับเป็นแหล่งข้อมูลล่ม
  gMuni.clearLayers();
  (j?.cams || []).forEach(c => {
    const lat = num(c.lat), lon = num(c.lon);
    if(!inBbox(lat, lon)) return;
    const at = new Date(c.capturedAt);
    const old = !(Date.now() - at < 2*60*60e3);
    L.marker([lat,lon], {icon: mkIcon('mk-cctv', old ? 'var(--ink-3)' : '#0f766e', 20, '📷', false), zIndexOffset:60})
      .bindPopup(()=>`
        <div class="pp-title">📷 ${esc(c.name)}</div>
        <div class="pp-sub">CCTV เทศบาลเมืองนราธิวาส · ภาพนิ่งอัปเดตทุก 1 ชั่วโมง</div>
        <img src="${VICAM}/${encodeURIComponent(c.file)}?v=${encodeURIComponent(c.capturedAt)}" alt="${esc(c.name)}"
          style="width:100%;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:var(--card-2);margin:6px 0"
          onerror="this.remove()" onclick="window.open(this.src,'_blank')">
        <div style="font-size:10.5px;color:${old ? 'var(--st-watch)' : 'var(--ink-3)'}">ภาพเมื่อ ${esc(at.toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}))}${old ? ' · ภาพเก่า (เกิน 2 ชม.)' : ''}</div>`, {maxWidth:320})
      .addTo(gMuni);
  });
}

/* ---------- 6.5) สถานีโทรมาตร กรมชลประทาน (telerid.rid.go.th) ----------
   ภาพ+ระดับน้ำมาจาก scraper (Playwright บนคอมในไทย) ที่ publish ไว้สาขา cam
   ดูวิธีตั้งค่าใน telerid-scraper/README.md · เปลี่ยน repo/สาขาได้ที่ TELERID_CAM
   raw.githubusercontent แคชไฟล์ 5 นาที → ต่อท้าย ?t=นาทีปัจจุบัน ให้ได้ไฟล์ล่าสุด (คนที่เปิดในนาทีเดียวกันยังใช้แคชร่วมกัน) */
const TELERID_CAM = 'https://raw.githubusercontent.com/usmanwaji/waterchaidantai/cam';
/* แหล่งที่ 2: Cloudflare Worker (telerid-proxy.worker.js) ดึงตรงจาก telerid ที่ศูนย์ BKK · ไม่ต้องเปิดคอม
   path เดียวกับสาขา cam · ดึงทั้ง 2 แหล่งพร้อมกัน ใช้แหล่งที่ค่าวัดใหม่กว่า (เท่ากันใช้ Worker) · แหล่งไหนล่มก็ยังเหลืออีกแหล่ง */
const TELERID_LIVE = 'https://telerid-proxy.newusmanwaji.workers.dev';
let teleBase = TELERID_CAM;   // แหล่งของชุดที่แสดงอยู่ · ภาพกล้อง/กราฟดึงจากแหล่งเดียวกัน
const teleUrl = (f, base = teleBase) => `${base}/${f}?t=${Math.floor(Date.now()/60000)}`;
const teleNewest = j => (j?.stations||[]).reduce((m, s) => s.levelDt && s.levelDt > m ? s.levelDt : m, '');
async function fetchTeleStations(){
  const [live, cam] = await Promise.allSettled([
    fetchJSON(teleUrl('stations.json', TELERID_LIVE), 12000),
    fetchJSON(teleUrl('stations.json', TELERID_CAM), 15000)]);
  const ok = r => r.status === 'fulfilled' && Array.isArray(r.value?.stations) && r.value.stations.length;
  const pickLive = ok(live) && (!ok(cam) || teleNewest(live.value) >= teleNewest(cam.value));
  if(pickLive) return {j: live.value, base: TELERID_LIVE};
  if(ok(cam)) return {j: cam.value, base: TELERID_CAM};
  throw new Error('no telerid source');
}
let teleUpdated = null, teleSeq = 0;
async function loadTelerid(pre){
  const seq = ++teleSeq;   // รอบโหลดซ้อนกัน (รีเฟรช 10 นาที + เช็กทุก 2 นาที) ให้รอบล่าสุดวาดอย่างเดียว
  // 1) ใช้ภาพ+ข้อมูลที่ scraper ดึงมา (สาขา cam) ก่อน
  try{
    const got = pre || await fetchTeleStations();
    if(seq !== teleSeq) return;
    const j = got.j;
    teleBase = got.base;
    const rows = Array.isArray(j?.stations) ? j.stations : [];
    teleUpdated = j?.updated || null;
    gTele.clearLayers();
    extraWl.tele = [];
    let n = 0;
    rows.forEach(d => {
      const lat = num(d.lat), lon = num(d.lon);
      if(lat==null || lon==null) return;
      if(PROV_SET.size && !PROV_SET.has(String(d.province||'').trim())) return;
      // แสดงสถานีที่ส่งค่าระดับน้ำจริง · สถานีที่ยังส่งข้อมูลแต่เซนเซอร์ระดับน้ำเป็น -9.99 (เช่น TX.358 มีกล้อง+ฝน) แสดงเป็นหมุดสีเทา
      // ไม่ส่งข้อมูลเลย / เก่ากว่ารอบดึงล่าสุดเกิน 6 ชม. → ไม่แสดง (กลับมาเองเมื่อสถานีส่งค่าใหม่)
      const wlOk = teleReporting(d, j.updated);
      if(!wlOk && !teleOnline(d, j.updated)) return;
      n++;
      // ตลิ่ง = ระดับวิกฤตของ ชป. (ไม่มีจึงใช้ bank) · เกณฑ์เดียวกับหน้าแรก
      const row = wlOk ? extraRow('tele', 'โทรมาตร ชป.', {code:String(d.code).trim(), name:String(d.name||d.code||'').trim(), lat, lon,
        prov:String(d.province||'').trim(), amphoe:String(d.amphur||'').replace(/^อำเภอ|^อ\./,'').trim(), river:d.basin||'',
        cur:num(d.level), bank:num(d.critical) ?? num(d.bank), warn:num(d.warning), pct:null,
        dt:thDt(new Date(d.levelDt || d.dt || j.updated))}) : null;
      const mk = L.marker([lat,lon], {icon: mkIcon('mk-tele', row ? extraColor(row, 'var(--data)') : 'var(--ink-3)', 18, '▲', !!row && !isStale(row.dt) && row.cls==='overflow'), zIndexOffset: wlOk ? 80 : 70})
        .bindPopup(()=>{
          // เวลาที่สถานีวัดค่า/ถ่ายภาพจริง (dt) · ไม่มีจึงใช้เวลาที่ scraper ส่งขึ้น
          const at = d.levelDt || d.dt || j.updated;
          const upd = at ? new Date(at).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}) : '';
          const img = d.hasImage
            ? `<img src="${got.base}/${encodeURIComponent(d.code)}.jpg?v=${encodeURIComponent(j.updated||'')}" alt="กล้อง ${esc(d.code)}" style="width:100%;border-radius:8px;border:1px solid var(--line);cursor:zoom-in;background:var(--card-2);margin:6px 0" onerror="this.remove()" onclick="window.open(this.src,'_blank')">`
            : '';
          const crit = d.critical ?? d.bank;
          // ค่า -9.99 = เซนเซอร์ไม่ส่งค่า · ค่าที่วัดเกิน 6 ชม. ไม่ใช่ "ตอนนี้" (เกณฑ์เดียวกับหน้าแรก)
          const bad = d.level!=null && d.level <= -9;
          const lv = d.level!=null && !bad ? d.level : null;
          // levelDt = เวลาวัดระดับน้ำ (scraper รุ่นใหม่) · ไม่มีก็ไม่ตัดสินว่าเก่า เพราะ dt อาจเป็นเวลาภาพกล้องที่ค้าง
          const old = lv!=null && d.levelDt && (Date.now() - new Date(d.levelDt)) > 6*3600e3;
          const noLv = lv==null
            ? `<div style="font-size:11.5px;color:var(--st-watch);background:var(--card-2);border-radius:6px;padding:5px 8px;margin:4px 0">${bad
                ? 'เซนเซอร์ระดับน้ำไม่ส่งค่า (-9.99) · ยังไม่มีค่าที่ใช้ได้'
                : 'สถานีนี้ไม่ส่งค่าระดับน้ำเข้าระบบโทรมาตร ชป. ขณะนี้'}</div>` : '';
          return `
          <div class="pp-title">▲ ${esc(d.name||d.code||'')} (${esc(d.code)})</div>
          <div class="pp-sub">${esc(d.basin||'')} · ${esc(d.amphur||'')} · ${tProv(String(d.province||'').trim())} · ${t('teleSrc')}</div>
          ${img}
          ${noLv}
          <dl class="pp-grid">
            ${lv!=null?`<dt>${t('ddpmWL')}</dt><dd><b style="${old?'color:var(--ink-3)':''}">${fmt(lv)}</b> ม.${old?' <span style="font-size:10.5px;color:var(--st-watch)">(ค่าเก่า)</span>':''}</dd>`:''}
            ${d.warning!=null?`<dt style="color:var(--st-watch)">ระดับเฝ้าระวัง</dt><dd>${fmt(d.warning)} ม.</dd>`:''}
            ${crit!=null?`<dt style="color:var(--st-danger)">ระดับวิกฤต</dt><dd>${fmt(crit)} ม.</dd>`:''}
          </dl>
          ${d.hasDetail?`<div class="tele-detail" data-code="${esc(d.code)}" style="font-size:11px;color:var(--ink-3);margin:4px 0">กำลังโหลดกราฟ…</div>`:''}
          <div style="font-size:10px;color:var(--ink-3)">${d.levelDt ? 'ค่าวัดล่าสุด ' : d.dt ? (img?'ภาพล่าสุด ':'ค่าวัดล่าสุด ') : 'ตรวจล่าสุด '}${esc(upd)}</div>
          <a class="pp-link" href="https://telerid.rid.go.th/#/" target="_blank">${t('teleView')}</a>`;
        }, {maxWidth:320})
        .addTo(gTele);
      if(row){ row.marker = mk; extraWl.tele.push(row); }
      if(d.hasDetail){
        mk.on('popupopen', (ev)=>{
          const el = ev.popup.getElement().querySelector('.tele-detail');
          if(!el || el.dataset.loaded) return;
          el.dataset.loaded = '1';
          renderTeleDetail(el, d.code);
        });
      }
    });
    renderSidebar();
  }catch(e){ /* ยังไม่มีสาขา cam / โหลดไม่ได้ → คงหมุดชุดเดิมไว้ */ }
  // (เลิกใช้ station_list สดของ telerid เป็นทางสำรอง: เบราว์เซอร์เรียกไม่ได้ (CORS) และไม่มีค่าระดับน้ำ)
}
/* สถานีโทรมาตร ชป. ที่ "ส่งค่าอยู่": มีค่าระดับน้ำจริง (ไม่ใช่ -9.99) และเวลาวัด (levelDt) ไม่เก่ากว่ารอบที่ scraper ดึง (updated) เกิน 6 ชม.
   เทียบกับเวลาดึง ไม่ใช่เวลาปัจจุบัน: ปิดคอมทุกเครื่องข้ามคืน สถานีที่ปกติยังแสดงพร้อมเวลาวัด ไม่หายทั้งชั้น
   ใช้ร่วมกับหน้าแรก (index.html มีฟังก์ชันเดียวกัน) */
function teleReporting(d, updated){
  if(d.level==null || !(d.level > -9)) return false;
  if(!d.levelDt) return true;   // scraper รุ่นเก่ายังไม่ส่ง levelDt → ดูจากค่าอย่างเดียว
  const ref = updated ? new Date(updated) : new Date();
  return (ref - new Date(d.levelDt)) <= 6*3600e3;
}
/* สถานีที่ยังส่งข้อมูลเข้าระบบ (เวลาวัดหรือภาพกล้องไม่เก่ากว่ารอบดึงเกิน 6 ชม.) แม้ระดับน้ำจะเป็น -9.99
   ใช้เฉพาะหน้าแผนที่ (ภาพกล้อง + กราฟฝน) · หน้าแรกจัดอันดับระดับน้ำจึงยังใช้ teleReporting */
function teleOnline(d, updated){
  if(!d.hasImage && !d.hasDetail) return false;
  const ref = updated ? new Date(updated) : new Date();
  const fresh = t => t && (ref - new Date(t)) <= 6*3600e3;
  return fresh(d.levelDt) || (d.hasImage && fresh(d.dt));
}
/* โทรมาตร ชป. เช็กถี่กว่าชั้นอื่น: ดู stations.json ทุก 2 นาที วาดใหม่เฉพาะเมื่อ scraper ส่งค่าใหม่ขึ้นมา
   (scraper โหมดสด ดึงทุก 2 นาที · สถานีวัดค่าทุก 15 นาที) · ข้ามถ้าซ่อนแท็บ/ปิดชั้น/กำลังเปิด popup สถานีอยู่ */
async function pollTelerid(){
  if(document.hidden || !map.hasLayer(gTele) || gTele.getLayers().some(m=>m.isPopupOpen())) return;
  try{
    const got = await fetchTeleStations();
    if(got.j?.updated && (got.j.updated !== teleUpdated || got.base !== teleBase)) await loadTelerid(got);
  }catch(e){}
}
setInterval(pollTelerid, 2*60*1000);
// กลับมาที่แท็บ: ตัวโหลดที่ค้างเกินรอบรันทันที (ดู every) · loadAll ที่เริ่มแล้วดึงโทรมาตรให้เอง จึงไม่ต้อง poll ซ้ำ
document.addEventListener('visibilitychange', ()=>{ if(!document.hidden){ catchUp(); if(!loadingAll){ pollTelerid(); pollDdpm(); } } });
gTele.on('add', pollTelerid);   // เปิดชั้นกลับมา → เช็กค่าใหม่ทันที

/* ระดับน้ำ ปภ. เช็กถี่ (เดิมมากับ loadAll ทุก 10 นาที + แคช ddpm-proxy 4 นาที = ช้าสุด ~14 นาที)
   ขอส่วน ddpm ของ home-proxy (นราธิวาส · cron ดึงต้นทางทุก DDPM_EVERY อยู่แล้ว จึงไม่เพิ่มภาระ ปภ.)
   ตั้งเวลาเช็กครั้งถัดไปตามรอบดึงของ Worker (เวลาดึง t + DDPM_EVERY + ครู่หนึ่ง) แทนการถามทุก 2 นาที → คำขอน้อยแต่ได้ชุดใหม่แทบทันที
   ข้ามถ้าซ่อนแท็บ / กำลังโหลดทั้งหน้า / เปิด popup ปภ. อยู่ (วาดหมุดใหม่จะปิด popup) */
const HOME_PROXY = 'https://home-proxy.newusmanwaji.workers.dev';
const DDPM_EVERY = 5*60*1000, DDPM_POLL_MIN = 2*60*1000;
let ddpmSeen = null, ddpmTimer = null;
async function pollDdpm(){
  clearTimeout(ddpmTimer);
  let next = DDPM_POLL_MIN;   // ข้ามรอบนี้ (popup เปิด/กำลังโหลด) → ลองใหม่เร็ว
  try{
    if(document.hidden || loadingAll || gDdpm.getLayers().some(m=>m.isPopupOpen && m.isPopupOpen())) return;
    const p = (await fetchJSON(`${HOME_PROXY}/home.json?parts=ddpm`, 8000))?.parts?.ddpm;
    // Worker ไม่มีชุดนี้ → รอบ loadAll ดึงตรงจาก ddpm-proxy เหมือนเดิม · ถามห่างลง
    if(!Array.isArray(p?.d?.data) || !p.d.data.length){ next = DDPM_EVERY; return; }
    next = Math.min(DDPM_EVERY, Math.max(DDPM_POLL_MIN, p.t + DDPM_EVERY + 20000 - Date.now()));
    if(p.t === ddpmSeen || loadingAll) return;
    ddpmSeen = p.t;
    await loadDdpm(p.d);
  }catch(e){}
  finally{ ddpmTimer = setTimeout(pollDdpm, next); }
}

/* ---------- 6.55) สถานีอุทกวิทยา ชป. (hyd-app.rid.go.th/hydro8h.html) ----------
   ระดับน้ำรายชั่วโมงของศูนย์อุทกวิทยาที่ 8 ผ่าน Worker hyd-proxy (hyd-app ตัดการเชื่อมต่อจาก IP นอกไทย)
   สถานีส่วนใหญ่ซ้ำกับชั้น "ระดับน้ำ" (thaiwater) → แสดงเฉพาะสถานีที่ thaiwater ไม่มี (ตอนนี้คือ X.199)
   ถ้า thaiwater ล่ม ก็แสดงครบทุกสถานีแทน · ใช้ชั้น "โทรมาตร ชป." ร่วมกับ telerid
   hyd-app ไม่ให้พิกัด → ใช้พิกัดจาก thaiwater · X.199 ไม่มีในข้อมูลเปิด: ใช้พิกัดจริงที่ผู้ดูแลเว็บระบุ (แม่น้ำสายบุรี ท้ายน้ำ X.184) */
const HYD_LIVE = 'https://hyd-proxy.newusmanwaji.workers.dev';
const HYD_COORDS = {
  'X.73':[6.33992,101.726959], 'X.73A':[6.16992,101.713257], 'X.119':[6.07114,102.035881], 'X.119A':[6.02261,101.974892],
  'X.184':[6.22716,101.496948], 'X.274':[5.83916,101.892143], 'X.199':[6.35179,101.49437],
};
const gHyd = L.layerGroup();
if(map.hasLayer(gTele)) gHyd.addTo(map);
gTele.on('add', ()=>map.addLayer(gHyd));
gTele.on('remove', ()=>map.removeLayer(gHyd));
let hydData = null;
async function loadHyd(){
  hydData = await fetchJSON(`${HYD_LIVE}/stations.json?t=${Math.floor(Date.now()/600000)}`, 30000);
  renderHyd();
}
function renderHyd(){
  if(!hydData || !Array.isArray(hydData.stations)) return;
  gHyd.clearLayers();
  extraWl.hyd = [];
  const have = new Set(wlStations.map(s=>String(s.code||'').trim()));
  hydData.stations.forEach(d => {
    const c = HYD_COORDS[d.code];
    if(!c || have.has(d.code)) return;
    if(d.level==null) return;
    // ค่าวัดเก่ากว่า 6 ชม. → หมุดสีเทา (สถานีอาจหยุดส่ง)
    const old = d.levelDt && (Date.now() - new Date(d.levelDt)) > 6*3600e3;
    const bank = num(d.bank);
    // เส้นเฝ้าระวัง = 85% ของความจุ แบบเดียวกับหน้าแรก
    const row = extraRow('hyd', 'อุทกวิทยา ชป.', {code:d.code, name:String(d.name||d.code).trim(), lat:c[0], lon:c[1],
      prov:String(d.province||'').trim(), amphoe:String(d.amphur||'').replace(/^อำเภอ|^อ\./,'').trim(), river:'',
      cur:num(d.level), bank, warn: FC.watchLine(d.code, bank), pct:null, dt: d.levelDt ? thDt(new Date(d.levelDt)) : ''});
    const over = row.cls==='overflow';
    const color = old ? 'var(--ink-3)' : extraColor(row, 'var(--data)');
    const pts = d.wl && Array.isArray(d.wl.v) ? d.wl.v : [];
    const prev3 = pts.length > 3 ? pts[pts.length-4] : null;
    const diff3 = prev3!=null ? d.level - prev3 : null;
    row.marker = L.marker([c[0],c[1]], {icon: mkIcon('mk-tele', color, 18, '▲', !old && over), zIndexOffset:85})
      .bindPopup(()=>{
        const at = d.levelDt ? new Date(d.levelDt).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}) : '';
        const toBank = d.bank!=null ? d.bank - d.level : null;
        return `
        <div class="pp-title">▲ ${esc(d.name||d.code)} (${esc(d.code)})</div>
        <div class="pp-sub">${esc(d.amphur||'')} · ${tProv(String(d.province||'').trim())} · กรมชลประทาน (สถานีอุทกวิทยา)</div>
        <dl class="pp-grid">
          <dt>${t('ddpmWL')}</dt><dd><b style="${old?'color:var(--ink-3)':''}">${fmt(d.level)}</b>${old?' <span style="font-size:10.5px;color:var(--st-watch)">(ค่าเก่า)</span>':''}</dd>
          ${d.bank!=null?`<dt style="color:var(--st-danger)">ระดับตลิ่ง</dt><dd>${fmt(d.bank)} ม.</dd>`:''}
          ${toBank!=null?`<dt>${toBank>=0?'ต่ำกว่าตลิ่ง':'สูงกว่าตลิ่ง'}</dt><dd>${fmt(Math.abs(toBank))} ม.</dd>`:''}
          ${diff3!=null?`<dt>3 ชม.ก่อน</dt><dd>${diff3>=0?'+':''}${diff3.toFixed(2)} ม.</dd>`:''}
          ${d.q!=null?`<dt>ปริมาณน้ำ</dt><dd>${fmt(d.q)} ลบ.ม./วิ</dd>`:''}
        </dl>
        ${teleDetailHTML({wl:d.wl, critical:d.bank, wlLabel:'ระดับน้ำ 24 ชม.'})}
        <div style="font-size:10px;color:var(--ink-3)">ค่าวัดล่าสุด ${esc(at)}</div>
        <a class="pp-link" href="https://hyd-app.rid.go.th/hydro8h.html" target="_blank" rel="noopener">${t('hydView')}</a>`;
      }, {maxWidth:320})
      .addTo(gHyd);
    extraWl.hyd.push(row);
  });
  renderSidebar();
}

/* ---------- 6.56) ระบบเตือนภัยล่วงหน้า กรมทรัพยากรน้ำ (EWS · ews.dwr.go.th) ----------
   สถานีวัดระดับน้ำ EWS ในนราธิวาส (6 สถานี เช่น STN2155 บ้านไอปาโจ · STN2233 ชุมชนยะกัง) ผ่าน Worker ews-proxy
   (ews.dwr.go.th ตัด IP นอกไทย · Worker ย่อข้อมูลทั้งประเทศเหลือเฉพาะนราธิวาส)
   ระดับน้ำวัดจากศูนย์เสาวัด ไม่มีตลิ่ง → ไม่ใช้สี % ของชั้นระดับน้ำ ใช้สถานะเตือนภัยของ EWS แทน
   ไม่มีกราฟ: กราฟของ EWS เป็นค่าเฉลี่ยสะสมรายวัน ไม่ใช่ระดับน้ำจริง */
const EWS_LIVE = 'https://ews-proxy.newusmanwaji.workers.dev';
// STN1798 บ้านท่าเรือ (อ.รือเสาะ) อยู่จุดเดียวกับ X.199 บ้านท่าเรือ ของ ชป. ในชั้นโทรมาตร ชป. → ไม่แสดงซ้ำ
const EWS_SKIP = new Set(['STN1798']);
const EWS_COLOR = ['var(--st-normal)', 'var(--st-watch)', 'var(--st-warn)', 'var(--st-danger)'];   // ปกติ · เฝ้าระวัง · เตรียมพร้อม · วิกฤติ
async function loadEws(){
  const j = await fetchJSON(`${EWS_LIVE}/stations.json?t=${Math.floor(Date.now()/600000)}`, 30000);
  if(!Array.isArray(j?.stations)) throw new Error('no ews data');
  gEws.clearLayers(); extraWl.ews = [];
  j.stations.forEach(d => {
    if(d.lat==null || d.lon==null || EWS_SKIP.has(d.code)) return;
    if(PROV_SET.size && !PROV_SET.has(String(d.province||'').trim())) return;
    // ค่าวัดเก่ากว่า 6 ชม. → หมุดสีเทา (สถานีอาจหยุดส่ง) · เกณฑ์เดียวกับชั้นโทรมาตร ชป.
    const old = !d.at || (Date.now() - new Date(d.at)) > 6*3600e3;
    const st = old ? 0 : (d.status || 0);
    const mk = L.marker([d.lat,d.lon], {icon: mkIcon('mk-ews', old ? 'var(--ink-3)' : EWS_COLOR[st], 17, '', st===3), zIndexOffset: old ? 60 : 90 + st*10})
      .bindPopup(()=>ewsPopup(d, old), {maxWidth:300})
      .addTo(gEws);
    if(st >= 1 && d.level!=null)
      extraWl.ews.push(Object.assign(extraRow('ews', 'เตือนภัย ทน.', {code:d.code, name:d.name, lat:d.lat, lon:d.lon, prov:String(d.province||'').trim(), amphoe:d.amphoe, river:'',
        cur:num(d.level), bank:null, pct:null, alert:FC.ewsAlert(st), dt:thDt(new Date(d.at))}), {marker:mk}));
  });
  renderSidebar();
}
function ewsPopup(d, old){
  const at = d.at ? new Date(d.at).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Bangkok'}) : '';
  const st = old ? 0 : (d.status || 0);
  const diff = d.level!=null && d.dailyAvg!=null ? d.level - d.dailyAvg : null;
  return `
  <div class="pp-title">◆ ${esc(d.name||d.code)} (${esc(d.code)})</div>
  <div class="pp-sub">${esc(d.amphoe)} · ${tProv(d.province)} · ${t('ewsSrc')}</div>
  <div class="pp-status"><span class="badge" style="background:${old ? 'var(--ink-3)' : EWS_COLOR[st]};font-size:12px;padding:3px 14px">${old ? t('wl_nodata') : t('ewsSt'+st)}</span></div>
  ${!old && d.warnBy ? `<div style="text-align:center;font-size:11px;color:var(--ink-2)">${t('ewsBy')}: ${esc(d.warnBy)}</div>` : ''}
  <dl class="pp-grid">
    <dt>${t('ewsLv')}</dt><dd><b style="${old?'color:var(--ink-3)':''}">${fmt(d.level)}</b>${old?` <span style="font-size:10.5px;color:var(--st-watch)">(${t('ewsOld')})</span>`:''}</dd>
    ${d.dailyAvg!=null && !old?`<dt>${t('ewsAvg')}</dt><dd>${fmt(d.dailyAvg)}</dd>`:''}
    ${diff!=null && !old?`<dt>${t('ewsDiff')}</dt><dd>${diff>=0?'+':''}${diff.toFixed(2)} ม.</dd>`:''}
    ${d.rain15!=null && !old?`<dt>${t('ewsRain15')}</dt><dd>${fmt(d.rain15,1)}</dd>`:''}
    ${d.rain12h!=null && !old?`<dt>${t('ewsRain12')}</dt><dd>${fmt(d.rain12h,1)}</dd>`:''}
    <dt>${t('time')}</dt><dd>${esc(at)}</dd>
  </dl>
  ${d.villages?.length ? `<div style="font-size:11px;color:var(--ink-2);margin-top:4px">${t('ewsVill')}: ${d.villages.map(esc).join(', ')}</div>` : ''}
  <div style="font-size:10px;color:var(--ink-3);margin-top:4px">${t('ewsNote')}</div>
  <a class="pp-link" href="https://ews1.dwr.go.th/ews/" target="_blank" rel="noopener">${t('ewsView')}</a>`;
}

/* ---------- 6.57) ฝั่งมาเลเซีย: ระดับน้ำ + ฝนสะสม ลุ่มน้ำโก-ลก (JPS · Public Infobanjir) ----------
   แม่น้ำโก-ลกเป็นแม่น้ำชายแดน ต้นน้ำและลำน้ำสาขาฝั่งซ้ายอยู่ในรัฐกลันตัน (Sg. Lanas แอร์ลานัส · Kg. Jenob · เขื่อน Bukit Kwong)
   น้ำจากฝั่งมาเลเซียมาถึงบูเก๊ะตา/สุไหงโก-ลกก่อนสถานีฝั่งไทยจะขึ้น → แสดงคู่กับสถานีฝั่งไทยเพื่อดูน้ำที่กำลังมา
   ข้อมูลผ่าน Worker jps-proxy (Infobanjir ไม่เปิด CORS · Worker ย่อทั้งประเทศ ~1.7 MB เหลือเฉพาะลุ่มโก-ลก ~5 KB)
   ระดับน้ำของ JPS วัดเทียบหมุดของมาเลเซีย ไม่ใช่ ม.รทก. → สีหมุดตามเกณฑ์ 4 ระดับของสถานีเอง ไม่ใช้ % ความจุลำน้ำแบบฝั่งไทย
   ไม่นับรวมในแถบสรุป/รายการสถานีจังหวัดนราธิวาส (เป็นสถานีนอกประเทศ) */
const JPS_PROXY = (()=>{ let o=null; try{ o = localStorage.getItem('jps_proxy'); }catch(e){} return o || 'https://jps-proxy.newusmanwaji.workers.dev'; })();
const JPS_ORIGIN = 'https://publicinfobanjir.water.gov.my';
const JPS_ST = {Normal:{c:'var(--st-normal)', o:0}, Alert:{c:'#eab308', o:1}, Warning:{c:'#ea580c', o:2}, Danger:{c:'var(--st-danger)', o:3}};
const JPS_OLD_MS = 3*3600e3;   // สถานีส่งทุก 15 นาที · เกิน 3 ชม. ถือว่าหยุดส่ง → หมุดเทา
const jpsOld = iso => !iso || (Date.now() - new Date(iso)) > JPS_OLD_MS;
const jpsTime = iso => iso ? new Date(iso).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Bangkok'}) : '';
/* สถานะตามเกณฑ์ของสถานี: ใช้ค่าเกณฑ์จากตาราง JPS ถ้ามีครบ ไม่งั้นใช้สถานะที่ JPS คำนวณให้ */
function jpsStatus(d){
  if(d.level==null) return null;
  if(d.danger!=null && d.level>=d.danger) return 'Danger';
  if(d.warning!=null && d.level>=d.warning) return 'Warning';
  if(d.alert!=null && d.level>=d.alert) return 'Alert';
  if(d.alert!=null) return 'Normal';
  return JPS_ST[d.status] ? d.status : null;
}
function jpsLegendHTML(){
  return `<h4>${t('legJps')}</h4>` + ['Normal','Alert','Warning','Danger']
    .map(k=>`<div class="lg"><span class="sw sq" style="background:${JPS_ST[k].c}"></span>${t('jpsSt_'+k)}</div>`).join('');
}
const jpsTrend = s => s==='Rising' ? ` <span style="color:var(--st-danger)">${t('up')}</span>`
  : s==='Receding' ? ` <span style="color:var(--st-normal)">${t('down')}</span>`
  : s==='No Change' ? ` <span style="color:var(--ink-3)">${t('steady')}</span>` : '';
let jpsData = null;
async function loadJps(){
  const j = await fetchJSON(`${JPS_PROXY}/stations.json?t=${Math.floor(Date.now()/600000)}`, 30000);
  if(!Array.isArray(j?.stations)) throw new Error('no jps data');
  jpsData = j;
  gJps.clearLayers();
  j.stations.forEach(d => {
    if(d.lat==null || d.lon==null) return;
    if(d.level!=null){
      const old = jpsOld(d.at), st = old ? null : jpsStatus(d);
      const color = st ? JPS_ST[st].c : 'var(--ink-3)';
      const rain = d.rainToday!=null && !jpsOld(d.rainAt) ? d.rainToday : null;
      const icon = L.divIcon({className:'', iconSize:[18,18], iconAnchor:[9,9], popupAnchor:[0,-8],
        html:`<div class="mk-jps-wrap"><div class="mk mk-jps ${st==='Danger'?'blink':''}" style="width:18px;height:18px;background:${color}"></div>${rain!=null&&rain>0?`<span class="drop-val">💧${fmt(rain,1)}</span>`:''}</div>`});
      L.marker([d.lat,d.lon], {icon, zIndexOffset: old ? 60 : 95 + (st?JPS_ST[st].o:0)*10,
        title:`${d.name} · ${fmt(d.level)} ม.${st?` · ${t('jpsSt_'+st)}`:''}`})
        .bindPopup(()=>jpsPopup(d), {maxWidth:320})
        .on('popupopen', e => jpsGraph(d, e.popup))
        .addTo(gJps);
    } else {
      // สถานีวัดฝนอย่างเดียว: หยดน้ำสีตามเกณฑ์ฝนเดียวกับชั้น "ฝน 24 ชม." · ไม่มีค่า/ค่าเก่า → หยดเทาเล็ก
      const old = jpsOld(d.rainAt), mm = old ? null : d.rainToday;
      const B = mm!=null ? rainBand(mm) : null;
      const color = B ? B.color : 'var(--ink-3)';
      const size = mm>90 ? 26 : mm>35 ? 22 : 18;
      L.marker([d.lat,d.lon], {icon: dropIcon(color, B?size:15, mm>90, mm!=null ? fmt(mm,1) : null), zIndexOffset: -140 + Math.round(Math.min(mm||0,100)),
        title:`${d.name} · ${mm!=null?fmt(mm,1)+' มม.':t('jpsNoRain')}`})
        .bindPopup(()=>jpsPopup(d), {maxWidth:300})
        .addTo(gJps);
    }
  });
}
function jpsPopup(d){
  const wl = d.level!=null, old = wl ? jpsOld(d.at) : false, st = wl && !old ? jpsStatus(d) : null;
  const rOld = jpsOld(d.rainAt), rain = !rOld ? d.rainToday : null;
  const toDanger = wl && d.danger!=null ? d.danger - d.level : null;
  const gid = 'jpsg-'+String(d.id).replace(/[^A-Za-z0-9_]/g,'');
  return `
  <div class="pp-title">${wl?'■':'💧'} ${esc(d.name)}</div>
  <div class="pp-sub">${esc(d.subBasin||'')}${d.subBasin?' · ':''}${d.district?`เขต ${esc(d.district)} `:''}รัฐกลันตัน มาเลเซีย</div>
  ${wl ? `<div class="pp-status"><span class="badge" style="background:${st?JPS_ST[st].c:'var(--ink-3)'};${st==='Alert'?'color:#1f2937;':''}font-size:12px;padding:3px 14px">${st?t('jpsSt_'+st):t('wl_nodata')}</span></div>` : ''}
  <dl class="pp-grid">
    ${wl?`<dt>${t('jpsLv')}</dt><dd><b style="${old?'color:var(--ink-3)':''}">${fmt(d.level)}</b>${old?` <span style="font-size:10.5px;color:var(--st-watch)">(${t('jpsOld')})</span>`:jpsTrend(d.trend)}</dd>`:''}
    ${d.normal!=null?`<dt>${t('jpsNormal')}</dt><dd>${fmt(d.normal)}</dd>`:''}
    ${d.alert!=null?`<dt style="color:#a16207">${t('jpsAlert')}</dt><dd>${fmt(d.alert)}</dd>`:''}
    ${d.warning!=null?`<dt style="color:#c2410c">${t('jpsWarning')}</dt><dd>${fmt(d.warning)}</dd>`:''}
    ${d.danger!=null?`<dt style="color:var(--st-danger)">${t('jpsDanger')}</dt><dd>${fmt(d.danger)}</dd>`:''}
    ${toDanger!=null && !old?`<dt>${toDanger>=0?t('jpsToDanger'):'สูงกว่าระดับอันตราย'}</dt><dd>${fmt(Math.abs(toDanger))} ม.</dd>`:''}
    ${wl?`<dt>${t('time')}</dt><dd>${esc(jpsTime(d.at))}</dd>`:''}
    <dt>${t('jpsRain')}</dt><dd><b>${rain!=null?fmt(rain,1):'–'}</b>${rain==null?` <span style="font-size:10.5px;color:var(--ink-3)">${t('jpsNoRain')}</span>`:''}</dd>
    ${d.rainAt?`<dt>${t('jpsRainAt')}</dt><dd>${esc(jpsTime(d.rainAt))}</dd>`:''}
  </dl>
  <div style="font-size:10px;color:var(--ink-3)">${t('jpsRainNote')}${d.rainFrom?` · ฝนจากสถานี ${esc(d.rainFrom)}`:''} · ที่มา: ${t('jpsSrc')}</div>
  ${wl?`<div id="${gid}" style="font-size:11px;color:var(--ink-3);margin-top:4px">${t('gload')}</div>
  <div style="font-size:10px;color:var(--ink-3);margin-top:4px">${t('jpsNote')}</div>`:''}
  <a class="pp-link" href="${wl?`${JPS_ORIGIN}/index.php/wl-graph/?stationid=${encodeURIComponent(d.id)}`:`${JPS_ORIGIN}/hujan/data-hujan/?state=KEL&type=NEGERI&lang=en`}" target="_blank" rel="noopener">${t('jpsView')}</a>`;
}
async function jpsGraph(d, popup){
  const gid = 'jpsg-'+String(d.id).replace(/[^A-Za-z0-9_]/g,'');
  const el = () => popup.getElement() && popup.getElement().querySelector('#'+gid);
  try{
    const g = await fetchJSON(`${JPS_PROXY}/graph.json?id=${encodeURIComponent(d.id)}&t=${Math.floor(Date.now()/900000)}`, 25000);
    const e = el(); if(!e) return;
    const html = Array.isArray(g?.v) ? teleWLChart({wl:{v:g.v}, warning:g.alert ?? d.alert, critical:g.danger ?? d.danger, wlLabel:t('jpsGraph')}) : '';
    e.style.color=''; e.innerHTML = html || t('gnone');
  }catch(err){ const e = el(); if(e) e.textContent = t('gfail'); }
}

/* ---------- 6.6) รายละเอียดสถานีโทรมาตร: กราฟระดับน้ำ + น้ำฝน + ภาพตัดลำน้ำ ----------
   ดึงไฟล์ {code}.detail.json (จาก scraper) ตอนเปิด popup แล้ววาดเป็น SVG ในตัว */
async function renderTeleDetail(el, code){
  try{
    const det = await fetchJSON(teleUrl(`${encodeURIComponent(code)}.detail.json`), 15000);
    const html = teleDetailHTML(det);
    el.style.color=''; el.innerHTML = html || '';
  }catch(e){ el.innerHTML=''; }
}
function teleDetailHTML(det){
  let h='';
  if(det.wl && Array.isArray(det.wl.v)) h += teleWLChart(det);
  if(det.rain && Array.isArray(det.rain.v)) h += teleRainChart(det);
  if(det.cross) h += teleCrossSection(det);
  return h;
}
function teleWLChart(det){
  const W=284,H=96,pl=36,pr=8,pt=8,pb=8;
  const v=det.wl.v, n=v.length;
  const pts=v.map((y,i)=>({i,y})).filter(p=>p.y!=null && p.y>-9);   // -9.99 = เซนเซอร์ไม่ส่งค่า
  if(pts.length<2) return '';
  const warn=det.warning, crit=det.critical;
  const ys=pts.map(p=>p.y);
  let ymin=Math.min(...ys), ymax=Math.max(...ys);
  if(warn!=null){ymin=Math.min(ymin,warn);ymax=Math.max(ymax,warn);}
  if(crit!=null){ymin=Math.min(ymin,crit);ymax=Math.max(ymax,crit);}
  const pad=(ymax-ymin)*0.12||0.2; ymin-=pad; ymax+=pad;
  const X=i=> pl+(W-pl-pr)*(i/(n-1));
  const Y=y=> pt+(H-pt-pb)*(1-(y-ymin)/(ymax-ymin));
  const line=pts.map((p,k)=>`${k?'L':'M'}${X(p.i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
  const gl=(y,c)=> (y!=null&&y>=ymin&&y<=ymax)?`<line x1="${pl}" y1="${Y(y).toFixed(1)}" x2="${W-pr}" y2="${Y(y).toFixed(1)}" stroke="${c}" stroke-width="1" stroke-dasharray="3 2"/>`:'';
  const yt=y=>`<text x="${pl-4}" y="${(Y(y)+3).toFixed(1)}" font-size="9" fill="var(--ink-3)" text-anchor="end">${y.toFixed(2)}</text>`;
  const last=pts[pts.length-1].y;
  return `<div style="font-size:11px;color:var(--ink-2);margin:6px 0 2px">${det.wlLabel||'ระดับน้ำ 48 ชม.'} <b style="color:var(--data)">${last.toFixed(2)} ม.</b></div>
  <svg viewBox="0 0 ${W} ${H}" style="width:100%;background:var(--card);border:1px solid var(--line);border-radius:6px">
    ${gl(warn,'var(--st-watch)')}${gl(crit,'var(--st-danger)')}
    <path d="${line}" fill="none" stroke="var(--data)" stroke-width="1.6"/>
    ${yt(ymax)}${yt(ymin)}
  </svg>`;
}
function teleRainChart(det){
  const v=det.rain.v.map(x=>x==null?0:x), n=v.length;
  if(!n) return '';
  const W=284,H=42,pl=36,pr=8,pt=6,pb=8;
  const ymax=Math.max(0.5,...v);
  const bw=(W-pl-pr)/n;
  const X=i=> pl+bw*i;
  const Y=y=> pt+(H-pt-pb)*(1-y/ymax);
  const bars=v.map((y,i)=> y>0?`<rect x="${X(i).toFixed(1)}" y="${Y(y).toFixed(1)}" width="${Math.max(0.8,bw-0.4).toFixed(1)}" height="${(H-pb-Y(y)).toFixed(1)}" fill="var(--data)"/>`:'').join('');
  const sum24=v.slice(-96).reduce((a,b)=>a+b,0);
  return `<div style="font-size:11px;color:var(--ink-2);margin:6px 0 2px">ฝนสะสม 24 ชม. <b style="color:var(--data)">${sum24.toFixed(1)} มม.</b></div>
  <svg viewBox="0 0 ${W} ${H}" style="width:100%;background:var(--card);border:1px solid var(--line);border-radius:6px">
    <text x="${pl-4}" y="${pt+6}" font-size="9" fill="var(--ink-3)" text-anchor="end">${ymax.toFixed(0)}</text>
    ${bars}
  </svg>`;
}
function teleCrossSection(det){
  const cs=det.cross;
  if(!cs||!Array.isArray(cs.distance)||!Array.isArray(cs.high)||cs.distance.length<2) return '';
  const W=284,H=118,pl=32,pr=8,pt=10,pb=14;
  const dist=cs.distance, high=cs.high;
  const xmin=Math.min(...dist), xmax=Math.max(...dist);
  const level=det.level!=null && det.level>-9 ? det.level : null, warn=cs.warning??det.warning, crit=cs.critical??det.critical;
  const ys=high.slice(); [level,warn,crit].forEach(y=>{if(y!=null)ys.push(y);});
  let ymin=Math.min(...ys), ymax=Math.max(...ys);
  const pad=(ymax-ymin)*0.1||0.3; ymin-=pad; ymax+=pad;
  const X=x=> pl+(W-pl-pr)*((x-xmin)/(xmax-xmin||1));
  const Y=y=> pt+(H-pt-pb)*(1-(y-ymin)/(ymax-ymin));
  const prof=dist.map((x,i)=>`${i?'L':'M'}${X(x).toFixed(1)},${Y(high[i]).toFixed(1)}`).join('');
  const earth=`${prof} L${X(xmax).toFixed(1)},${(H-pb).toFixed(1)} L${X(xmin).toFixed(1)},${(H-pb).toFixed(1)} Z`;
  const water=(level!=null&&level>ymin)?`<rect x="${pl}" y="${Y(level).toFixed(1)}" width="${(W-pl-pr).toFixed(1)}" height="${(H-pb-Y(level)).toFixed(1)}" fill="#7dd3fc" opacity="0.7"/>`:'';
  const hl=(y,c,lbl)=> (y!=null&&y>=ymin&&y<=ymax)?`<line x1="${pl}" y1="${Y(y).toFixed(1)}" x2="${W-pr}" y2="${Y(y).toFixed(1)}" stroke="${c}" stroke-width="1" stroke-dasharray="3 2"/><text x="${W-pr}" y="${(Y(y)-2).toFixed(1)}" font-size="8" fill="${c}" text-anchor="end">${lbl}</text>`:'';
  return `<div style="font-size:11px;color:var(--ink-2);margin:6px 0 2px">ภาพตัดลำน้ำ</div>
  <svg viewBox="0 0 ${W} ${H}" style="width:100%;background:var(--data-wash);border:1px solid var(--line);border-radius:6px">
    ${water}
    <path d="${earth}" fill="#d6c7a8" stroke="#a1885a" stroke-width="1"/>
    ${hl(crit,'var(--st-danger)','วิกฤต')}${hl(warn,'var(--st-watch)','เฝ้าระวัง')}
    ${(level!=null&&level>=ymin&&level<=ymax)?`<line x1="${pl}" y1="${Y(level).toFixed(1)}" x2="${W-pr}" y2="${Y(level).toFixed(1)}" stroke="var(--data)" stroke-width="1.5"/><text x="${pl}" y="${(Y(level)-2).toFixed(1)}" font-size="8" fill="var(--data)">น้ำ ${level.toFixed(2)}</text>`:''}
  </svg>`;
}

/* ---------- 6) จุดเสี่ยงน้ำท่วมฉับพลัน 24 ชม. (HII) ---------- */
async function loadFlashFlood(){
  const banner = document.getElementById('banner');
  gRisk.clearLayers(); riskAreas = [];
  try{
    const g = await fetchJSON('https://api.hii.or.th/v2/4UQaYnf0Bx4fXPYyCdDRbqHyXH9Ixvd2nVUjaN1cLBY=/warning/flashflood-24h');
    const areas = (g?.area || g?.data?.area || []).filter(a => PROV_SET.has(a.province));
    riskAreas = areas;
    areas.forEach(a => {
      const lat = num(a.latitude), lon = num(a.longitude);
      if(lat==null || lon==null) return;
      const mm = num(a.sum_rainfall_24h);
      L.marker([lat,lon], {icon: mkIcon('mk-risk', 'var(--st-warn)', 20, '⚠', true), zIndexOffset:300})
        .bindPopup(()=>`
          <div class="pp-title">${t('riskTitle')}</div>
          <div class="pp-sub">${esc(a.tambon||'')} · ${esc(a.amphoe||'')} · ${tProv(a.province)}</div>
          <dl class="pp-grid">
            <dt>${t('riskRain')}</dt><dd>${fmt(mm,1)}</dd>
            <dt>${t('time')}</dt><dd>${esc(a.latest_rainfall_datetime||'')}</dd>
          </dl>
          <div style="text-align:center;font-size:10.5px;color:var(--ink-3);margin-top:4px">${t('riskSrc')}</div>`, {maxWidth:270})
        .addTo(gRisk);
    });
    if(areas.length){
      const spots = [...new Set(areas.map(a=>`${a.amphoe} · ${tProv(a.province)}`))].slice(0,6).join(', ');
      banner.innerHTML = `${t('bannerFF')} ${esc(spots)}${areas.length>6?' '+t('andMore'):''}`;
      banner.classList.add('show');
    } else banner.classList.remove('show');
  }catch(e){
    // API หลักถูกบล็อก CORS ในบางเครือข่าย → ใช้รายงานพื้นที่เสี่ยง (CSV) ของ สสน. แทน (ระดับตำบล ไม่มีพิกัด)
    try{
      const txt = await fetch('https://fews2.hii.or.th/model-output/data_portal/flashflood/flashflood_report.txt').then(r=>r.text());
      const rows = txt.split('\n').slice(1).map(l=>[...l.matchAll(/"([^"]*)"/g)].map(m=>m[1]))
        .filter(c=>c.length>=4 && PROV_SET.has(c[1]));
      if(rows.length){
        const spots = [...new Set(rows.map(c=>`${c[2]} · ${tProv(c[1])}`))].slice(0,6).join(', ');
        banner.innerHTML = `${t('bannerFF')} ${esc(spots)}${rows.length>6?' '+t('andMore'):''}`;
        banner.classList.add('show');
      } else banner.classList.remove('show');
    }catch(e2){ banner.classList.remove('show'); }
  }
}

/* ---------- 7) ขอบเขตจังหวัด (GeoJSON, มีแหล่งสำรอง) ---------- */
const BND_SOURCES = [
  'https://raw.githubusercontent.com/apisit/thailand.json/master/thailand.json',
  'https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/master/provinces.geojson'
];
const BND_NAMES = ['นราธิวาส','Narathiwat'];
async function loadBoundaries(){
  for(const src of BND_SOURCES){
    try{
      const gj = await fetchJSON(src, 40000);
      const feats = (gj.features||[]).filter(f => {
        const props = f.properties || {};
        return Object.values(props).some(v => typeof v==='string' && BND_NAMES.includes(v.trim()));
      });
      if(feats.length < PROVINCES.length) continue;
      gBnd.clearLayers();
      // เส้นขอบสองชั้น: ขาวด้านล่าง + เข้มด้านบน ให้เห็นชัดทั้งแผนที่ถนนและดาวเทียม
      L.geoJSON({type:'FeatureCollection',features:feats}, {pane:'bnd', interactive:false,
        style:{color:'#ffffff', weight:5, opacity:.9, fill:false}}).addTo(gBnd);
      L.geoJSON({type:'FeatureCollection',features:feats}, {pane:'bnd', interactive:false,
        style:{color:'var(--ink-2)', weight:2.2, opacity:1, dashArray:'6 3', fill:true, fillColor:'var(--signal)', fillOpacity:0.03}}).addTo(gBnd);
      // ป้ายชื่อจังหวัด
      feats.forEach(f => {
        const props = f.properties || {};
        const raw = Object.values(props).find(v => typeof v==='string' && BND_NAMES.includes(v.trim()));
        const thai = {'Satun':'สตูล','Songkhla':'สงขลา','Pattani':'ปัตตานี','Yala':'ยะลา','Narathiwat':'นราธิวาส'}[raw?.trim()] || raw?.trim();
        try{
          const c = L.geoJSON(f).getBounds().getCenter();
          L.marker(c, {pane:'bnd', interactive:false,
            icon: L.divIcon({className:'provlabel', html:`<div>${esc(tProv(thai))}</div>`, iconSize:[120,20], iconAnchor:[60,10]})
          }).addTo(gBnd);
        }catch(e){}
      });
      return;
    }catch(e){ /* ลองแหล่งถัดไป */ }
  }
}
/* ================= Sidebar ================= */
function renderSidebar(){
  const q = document.getElementById('search').value.trim().toLowerCase();
  const inProv = allWl().filter(s => filterProv==='all' || s.prov===filterProv);
  const counts = {};
  Object.keys(WL_CLASSES).forEach(k=>counts[k]=0);
  counts.nodata = 0;
  renderSrcWarn();
  inProv.forEach(s=>counts[wlBucket(s)]++);

  document.getElementById('summary').innerHTML = ['overflow','near','watch','high','normal','low','critlow'].map(k=>{
    const C = WL_CLASSES[k];
    return `<div class="sumcard ${filterClass===k?'active':''}" style="background:${C.color}" onclick="toggleClass('${k}')">
      <b>${counts[k]}</b><span>${wlLabel(k)}</span></div>`;
  }).join('');

  const nd = document.getElementById('nodataTally');
  if(nd) nd.innerHTML = counts.nodata
    ? `<button class="nd ${filterClass==='nodata'?'active':''}" onclick="toggleClass('nodata')">
         <i></i>${t('wl_nodata')}<b>${counts.nodata}</b></button>`
    : '';

  const list = inProv
    .filter(s => !filterClass || wlBucket(s)===filterClass)
    .filter(s => !q || [s.name,s.river,s.amphoe,s.code,s.prov].join(' ').toLowerCase().includes(q))
    // สถานีที่ไม่มีข้อมูลปัจจุบันให้ไปอยู่ท้ายรายการ ไม่ปนอยู่บนสุดเหมือนสถานีเร่งด่วนจริง
    .sort((a,b)=> (wlBucket(a)==='nodata') - (wlBucket(b)==='nodata')
               || WL_CLASSES[a.cls].order - WL_CLASSES[b.cls].order
               || (b.pct??-1)-(a.pct??-1));

  document.getElementById('list').innerHTML = list.map(s=>{
    return `<div class="item" style="border-left-color:${wlBadge(s).color}" onclick="focusStation('${s.id}')">
      <div class="nm">${esc(s.name)} ${s.code?`<span style="color:var(--ink-3);font-weight:400">(${esc(s.code)})</span>`:''}</div>
      <div class="sub">${esc(s.river||'')} · ${esc(s.amphoe)} · ${tProv(s.prov)}${s.tag?` · ${esc(s.tag)}`:''} ${isStale(s.dt, s.src)?`<span class="stale">${s.src==='ddpm' ? 'ข้อมูลเก่ากว่า 24 ชม.' : t('stale')}</span>`:''}</div>
      <div class="row2">
        <span class="badge" style="background:${wlBadge(s,0,' ').color}">${wlBadge(s,0,' ').text}</span>
        <span style="color:var(--ink-3)">${s.msl!=null?fmt(s.msl)+' m':''}${trendArrow(s)}</span>
      </div></div>`;
  }).join('') || `<div style="text-align:center;color:var(--ink-3);font-size:13px;padding:20px 0">${t('listEmpty')}</div>`;
}

function toggleClass(k){ filterClass = (filterClass===k) ? null : k; renderSidebar(); }
function toggleSidebar(){
  const sb = document.getElementById('sidebar');
  const btn = document.getElementById('btnCollapse');
  const hidden = sb.classList.toggle('hidden');
  btn.classList.toggle('closed', hidden);
  btn.textContent = hidden ? '▶' : '◀';
  setTimeout(()=>map.invalidateSize(), 250);
}
function focusStation(id){
  const extra = allWl().find(s=>s.id===id && s.marker);
  const m = extra ? extra.marker : markersById[id];
  if(!m) return;
  // อุทกวิทยา ชป. อยู่ใน gHyd ซึ่งเปิด/ปิดตามชั้นโทรมาตร ชป.
  const [g, ly] = !extra ? [gWL,'lyWL'] : extra.src==='ddpm' ? [gDdpm,'lyDdpm'] : extra.src==='ews' ? [gEws,'lyEws'] : [gTele,'lyTele'];
  if(!map.hasLayer(g)){ map.addLayer(g); document.getElementById(ly).checked = true; }
  if(window.innerWidth<=768) document.getElementById('sidebar').classList.remove('open');
  map.flyTo(m.getLatLng(), Math.max(map.getZoom(), 12), {duration:.6});
  // เปิดอยู่แล้วไม่สั่งซ้ำ: Leaflet จะวาดเนื้อหาใหม่โดยไม่ยิง popupopen กราฟ/ภาพจึงค้างที่ "กำลังโหลด"
  setTimeout(()=>{ if(!m.isPopupOpen()) m.openPopup(); }, 650);
}

document.getElementById('search').addEventListener('input', renderSidebar);
const PROV_VIEWS = {
  'all':[[6.85,100.85],8],
  'สตูล':[[6.75,100.05],10],
  'สงขลา':[[7.10,100.60],9],
  'ปัตตานี':[[6.70,101.30],10],
  'ยะลา':[[6.30,101.25],10],
  'นราธิวาส':[[6.20,101.75],10]
};
document.querySelectorAll('.provbtn').forEach(b=>{
  b.onclick = () => {
    document.querySelectorAll('.provbtn').forEach(x=>x.classList.remove('active'));
    b.classList.add('active');
    filterProv = b.dataset.prov;
    renderSidebar();
    const v = PROV_VIEWS[filterProv];
    if(v) map.flyTo(v[0], v[1], {duration:.6});
  };
});

/* ================= คัดลอกรายงานสถานการณ์ ================= */
async function copyReport(){
  // รายงานใช้ฝน/เขื่อนแม้ปิดชั้นอยู่ · รอไม่เกิน 1 วิ เพราะเบราว์เซอร์ให้คัดลอกได้เฉพาะช่วงสั้น ๆ หลังกดปุ่ม
  await Promise.race([Promise.allSettled([loadRain(), loadDam()]), new Promise(r=>setTimeout(r, 1000))]);
  const now = new Date().toLocaleString(locale(),{dateStyle:'medium', timeStyle:'short'});
  const lines = [t('rpTitle'), `${now}`, ''];
  PROVINCES.forEach(p=>{
    const st = allWl().filter(s=>s.prov===p.name);
    if(!st.length) return;
    const o = st.filter(s=>wlBucket(s)==='overflow').length, n = st.filter(s=>wlBucket(s)==='near').length, w = st.filter(s=>wlBucket(s)==='watch').length, h = st.filter(s=>wlBucket(s)==='high').length;
    lines.push(`• ${tProv(p.name)}: ${wlLabel('overflow')} ${o} · ${wlLabel('near')} ${n} · ${wlLabel('watch')} ${w} · ${wlLabel('high')} ${h} / ${st.length} ${t('rpStations')}`);
  });
  const crit = allWl().filter(s=>WL_URGENT.has(wlBucket(s)))
    .sort((a,b)=>WL_CLASSES[a.cls].order-WL_CLASSES[b.cls].order || (b.pct??0)-(a.pct??0)).slice(0,10);
  const miss = missingSrc();
  if(miss.length) lines.push('', `⚠ ข้อมูลไม่ครบ: ไม่มีค่าล่าสุดจาก ${miss.join(' · ')} จำนวนสถานีอาจต่ำกว่าจริง`);
  lines.push('');
  if(crit.length){
    lines.push(t('rpCrit'));
    crit.forEach(s=>lines.push(`  - ${s.name}${s.code?` (${s.code})`:''} ${s.amphoe}·${tProv(s.prov)} · ${wlLabel(s.cls)} ${s.pct!=null?fmt(s.pct,0)+'%':''} (${fmt(s.diff)} m)`));
  } else lines.push(miss.length ? 'ยังไม่พบสถานีเฝ้าระวังในข้อมูลที่อ่านได้' : t('rpNoCrit'));
  const topRain = [...rainSpots].sort((a,b)=>b.mm-a.mm).slice(0,3);
  if(topRain.length){
    lines.push('', t('rpRainMax'));
    topRain.forEach(r=>lines.push(`  - ${r.name} ${r.amphoe}·${tProv(r.prov)} ${fmt(r.mm,1)} mm`));
  }
  if(damList.length){
    lines.push('', t('rpDam'));
    damList.forEach(d=>lines.push(`  - ${d.name} ${d.pct!=null?fmt(d.pct,1)+t('pctcap'):t('nodata')}`));
  }
  if(riskAreas.length){
    lines.push('', t('rpRisk'));
    [...new Set(riskAreas.map(a=>`${a.amphoe} · ${tProv(a.province)}`))].slice(0,8).forEach(x=>lines.push(`  - ${x}`));
  }
  lines.push('', t('rpSrc'));
  const text = lines.join('\n');
  const done = () => { const b=document.getElementById('btnReport'); const old=b.textContent; b.textContent='✅ '+t('copied'); setTimeout(()=>b.textContent=t('report'), 2500); };
  if(navigator.clipboard?.writeText){ navigator.clipboard.writeText(text).then(done).catch(()=>fallbackCopy(text,done)); }
  else fallbackCopy(text,done);
}
function fallbackCopy(text,done){
  const ta=document.createElement('textarea'); ta.value=text; document.body.appendChild(ta);
  ta.select(); try{document.execCommand('copy'); done();}catch(e){} document.body.removeChild(ta);
}

/* ================= ข้อความบนหน้า ================= */
function applyLang(){
  document.getElementById('hTitle').innerHTML = `${t('title')}<small id="hSub">${t('sub')}</small>`;
  document.getElementById('btnRefreshTxt').textContent = t('refresh');
  document.getElementById('search').placeholder = t('search');
  const allBtn = document.querySelector('.provbtn[data-prov="all"]');
  if(allBtn) allBtn.textContent = t('all');
  document.querySelectorAll('.provbtn').forEach(b=>{
    if(b.dataset.prov!=='all') b.textContent = '🏙️ ' + tProv(b.dataset.prov);
  });
  [['tWL','lyWL'],['tRain','lyRain'],['tDam','lyDam'],['tSea','lySea'],['tCctv','lyCctv'],['tDdpm','lyDdpm'],['tMuni','lyMuni'],['tTele','lyTele'],['tEws','lyEws'],['tJps','lyJps'],['tRisk','lyRisk'],['tZone','lyZone'],['tRadar','lyRadar']]
    .forEach(([sp,key])=>{ const el=document.getElementById(sp); if(el) el.textContent = t(key); });
  renderRadarBar();   // ป้ายเวลา/ปุ่มเล่นในแถบเรดาร์เปลี่ยนภาษาด้วย
  onwrApplyLang();
  document.getElementById('btnReport').textContent = t('report');
  document.getElementById('btnDdpm').textContent = t('extDdpm');
  document.getElementById('btnTelerid').textContent = t('extTelerid');
  document.getElementById('ddpmTitle').textContent = t('ddpmModalTitle');
  document.getElementById('ddpmNewTab').textContent = t('ddpmNewTabLbl');
  document.getElementById('ddpmNote').textContent = t('ddpmNoteTxt');
  document.getElementById('fSrc').textContent = t('src');
  document.getElementById('fNote').innerHTML = t('note');
  document.getElementById('btnHelp').textContent = t('help');
  document.getElementById('hbTitle').textContent = t('helpTitle');
  document.getElementById('hbBody').innerHTML = t('helpBody');
  buildLegend();
  renderSidebar();
}

/* ================= เริ่มทำงาน ================= */
applyLang();
loadAll();
loadBoundaries();
every(10*60*1000, loadAll);
pollDdpm();

/* วาดแม่น้ำสายหลัก (thick blue) */
if (window.OMSRivers) window.OMSRivers.drawLeaflet(map);
