/* js/dwr.js · สถานีโทรมาตรกรมทรัพยากรน้ำ (telemetry.dwr.go.th) ในนราธิวาส ครบทุกสถานี
 * ใช้ร่วมกัน: หน้าแรก · แผนที่ · เช็คพื้นที่ฉัน   (สถานีเตือนภัย EWS ของ ทน. อีกระบบ ดู ews-proxy)
 * รายชื่อจากแผนที่ของระบบ ทน. เอง (26 ธ.ค. 69) · มีสถานีใหม่เพิ่มรหัสใน CODES
 *   TA210505 สะพานศรีสังวาลย์ อ.สุคิริน (แม่น้ำสายบุรี)     TA210506 สะพานแม่น้ำสายบุรี อ.ศรีสาคร
 *   TA210603 สะพานข้ามคลองบองอ อ.ระแงะ
 *   TA210602 สะพานข้ามคลองแตแร อ.จะแนะ (หยุดส่งค่าตั้งแต่ ก.ย. 69)
 *   TA210703 สะพานข้ามชายแดนไทยมาเลเซีย อ.สุไหงโก-ลก (มีแต่กล้อง ภาพล่าสุด พ.ค. 69)
 * ต้องโหลดหลัง js/thaiwater.js (แคช + พักเมื่อเจอ 429)
 */
(function(){
'use strict';
const CODES = ['TA210505','TA210506','TA210603','TA210602','TA210703'];
const url = c => `https://telemetry.dwr.go.th/api/public/station/getByCode/${c}`;
const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
const H = 3600e3;

function parse(j){
  const v = j?.value, e = v?.fullCon?.entity, cur = v?.stationCurrentData || {};
  const lat = num(e?.point?.lat), lon = num(e?.point?.lon);
  if(!e || lat==null || lon==null) return null;
  const banks = [num(e.lbMsl), num(e.rbMsl)].filter(x => x!=null && x > 0);
  const bank = banks.length ? Math.min(...banks) : null, bed = num(e.bbMsl), top = num(e.datumMsl);
  /* ค่าผิดพลาดของเซนเซอร์: สูงกว่าจุดติดตั้งเซนเซอร์ (datumMsl) เป็นไปไม่ได้
     เช่น TA210506 ค้างที่ 36.49 ม. (227%) ขณะที่กราฟรายชั่วโมงอยู่ที่ 24.9 ม. */
  const okTop = x => x!=null && (top==null || x < top);
  const past = (v.wlChart?.past || []).map(p => ({t:+new Date(p.date), v:num(p.value)})).filter(p => okTop(p.v) && !isNaN(p.t));
  let msl = num(cur.wl), at = +new Date(cur.wlTimeStamp), note = '';
  if(!cur.wlTimeStamp || isNaN(at)) msl = null;
  const last = past.filter(p => isNaN(at) || p.t < at).pop();
  /* สถานีที่ไม่มี datumMsl: สูงเกินตลิ่ง 3 ม. และกระโดดจากค่าก่อนหน้า (ใน 3 ชม.) เกิน 3 ม. ถือว่าผิดพลาด
     น้ำท่วมจริงจะค่อย ๆ ขึ้นผ่านค่ารายชั่วโมง จึงไม่เข้าเงื่อนไขนี้ */
  const jump = msl!=null && top==null && bank!=null && msl > bank + 3 && last && at - last.t <= 3*H && msl - last.v > 3;
  if(msl!=null && (!okTop(msl) || jump)){
    note = 'ค่าล่าสุดของเซนเซอร์ผิดปกติ ใช้ค่ารายชั่วโมงก่อนหน้า';
    msl = last ? last.v : null; at = last ? last.t : NaN;
  }
  const prev = msl==null ? null : past.filter(p => p.t <= at - 0.9*H).pop();
  const pct = msl!=null && bank!=null && bed!=null && bank > bed ? (msl - bed) / (bank - bed) * 100 : null;
  return { code:e.stationCode, name:(e.stnNameTh || e.stationCode).trim(), river:e.stream || v.fullCon.subBasin?.label || '',
    amphoe:v.fullCon.districtLabel?.label || '', prov:v.fullCon.provinceLabel?.label || '', lat, lon,
    msl, dt: msl!=null ? new Date(at) : null, prev: prev ? prev.v : null, bank, bed, pct,
    warn:num(e.wlFw), crit:num(e.wlFc), q: note ? null : num(cur.fr), note, past,
    cam: e.cctvEnabled && e.cctvLatestSnapshotPath ? {path:e.cctvLatestSnapshotPath, at:cur.lastUpdateCctv} : null };
}
/* แหล่งไหนได้ก็ใช้ · ไม่ได้เลยสักสถานี → โยน error */
async function load(){
  const res = await Promise.allSettled(CODES.map(c => window.ThaiWater.get(url(c), 30000)));
  const out = res.map(r => r.status==='fulfilled' ? parse(r.value) : null).filter(Boolean);
  if(!out.length) throw new Error('no dwr data');
  return out;
}
window.DWR = {CODES, load, parse};
})();
