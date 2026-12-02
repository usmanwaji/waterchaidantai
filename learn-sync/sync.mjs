/* learn-sync/sync.mjs · ดึงสื่อจากเมนู "ความรู้ภัยพิบัติ" ของห้องสมุดอิเล็กทรอนิกส์ ปภ. มาไว้ใช้บน learn.html
 *
 *   cd learn-sync && npm install && cd ..     (ครั้งแรกครั้งเดียว · ติดตั้ง sharp ไว้ย่อภาพปก)
 *   node learn-sync/sync.mjs                   (รันจากโฟลเดอร์ราก repo · รันซ้ำได้ ไฟล์ที่มีแล้วไม่โหลดซ้ำ)
 *
 * ผลลัพธ์
 *   data/learn-ddpm.json   รายการสื่อทั้งหมด (หน้า learn.html อ่านไฟล์นี้)
 *   learn/ddpm/            ไฟล์แนบและภาพปกที่เล็กกว่า 5 MB เก็บไว้บนเซิร์ฟเวอร์ naraflood.com เอง
 *                          ไฟล์ที่ใหญ่กว่านั้นไม่โหลดมา ลิงก์ไปที่เซิร์ฟเวอร์ของ ปภ. ตรง
 *
 * API ของเว็บ ปภ. (Nuxt) ไม่ต้องล็อกอินสำหรับรายการเนื้อหา · เมนูหลักต้องล็อกอิน จึงกำหนดเลขเมนูไว้ในตาราง MENUS
 */
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { posix } from 'node:path';
const { join } = posix;
import sharp from 'sharp';

const API = 'https://elibrary.disaster.go.th/apiv1/apps/minisite_DDPME-Library/999/';
const SITE = 'https://elibrary.disaster.go.th/DDPME-Library/';
const MAX_LOCAL = 5 * 1024 * 1024;
const OUT_JSON = 'data/learn-ddpm.json';
const OUT_DIR = 'learn/ddpm';

/* เมนูย่อยทั้ง 5 ของ "ความรู้ภัยพิบัติ" · aud = ผู้ชมที่เห็นโดยปริยาย (public | staff | both) */
const MENUS = [
  { kind: 'videoes', id: 32160, aud: 'staff',  page: 'vdo' },  // การจัดการภัยพิบัติ (บรรยายหลักสูตรของสถาบันพัฒนาบุคลากร ปภ.)
  { kind: 'videoes', id: 31726, aud: 'both',   page: 'vdo' },  // ความรู้ภัยพิบัติ
  { kind: 'videoes', id: 31729, aud: 'public', page: 'vdo' },  // ข่าวภัยพิบัติ
  { kind: 'videoes', id: 32765, aud: 'public', page: 'vdo' },  // รู้ทันภัยกับ ปภ.
  { kind: 'content', id: 31747, aud: 'both',   page: 'cms' }   // แหล่งเรียนรู้
];

/* ไม่เกี่ยวกับงานภัยพิบัติ: สอนอัดคลิป PowerPoint/OBS 3 รายการ และประเพณีลอยกระทง */
const SKIP = new Set(['91719', '91716', '91700', '97183']);
/* ปรับผู้ชมรายชิ้นให้ต่างจากค่าของเมนู */
const AUD = {
  '1047': 'staff', '887': 'public', '892': 'public', '893': 'both', '886': 'public',
  '111784': 'public', '111783': 'public', '99518': 'public', '89595': 'public', '87184': 'public',
  '96495': 'staff', '96355': 'staff', '96330': 'staff', '84783': 'staff', '95012': 'staff',
  '84765': 'staff', '94356': 'staff', '107000': 'staff', '104662': 'staff'
};
/* สื่อที่ตรงกับภัยของนราธิวาส (น้ำท่วม น้ำป่า ดินโคลน มรสุม คลื่น การเตือนภัย ศูนย์พักพิง) ขึ้นก่อนและมีตัวกรองแยก */
const FLOOD = /น้ำท่วม|น้ำป่า|ดินโคลน|โคลนถล่ม|น้ำหลาก|มรสุม|Monsoon|Flood|คลื่น|ฝน|แจ้งเตือน|เตือนภัย|Alert|พักพิง|ผู้ประสบภัย|เตรียมพร้อม|รับมือ|ตาลิม|เขื่อนกันคลื่น|Delta Works|Water Management|ตะโหมด|วงจรจัดการ/i;

const UA = { 'User-Agent': 'Mozilla/5.0 (naraflood learn-sync)' };

async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (!r.ok) throw new Error(r.status + ' ' + url);
      return await r.json();
    } catch (e) {
      if (i === 2) throw e;
      await new Promise(ok => setTimeout(ok, 1500 * (i + 1)));
    }
  }
}

async function listMenu(m) {
  const items = [];
  let name = '';
  for (let page = 1; ; page++) {
    const d = await getJson(`${API}${m.kind}/${m.id}?TypeMenu=MainMenu&page=${page}&pagesize=50&group_id=0`);
    name = d.MenuInfo?.data?.Name || name;
    const data = d.data && typeof d.data === 'object' ? d.data : {};
    items.push(...(data.result || []));
    if (page >= Number(data.total_page || 1)) break;
  }
  return { name, items };
}

const text = html => String(html || '')
  .replace(/<br\s*\/?>/gi, ' ').replace(/<\/p>/gi, ' ').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\s+/g, ' ').trim();

function video(html) {
  const src = (String(html || '').match(/<iframe[^>]+src="([^"]+)"/i) || [])[1];
  if (!src) return null;
  const yt = src.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/);
  if (yt) return { yt: yt[1] };
  if (/facebook\.com\/plugins\/video/.test(src)) return { fb: src.replace(/&amp;/g, '&') };
  return null;
}

/* โหลดไฟล์มาเก็บถ้าเล็กกว่า 5 MB · ใหญ่กว่าคืน null ให้ลิงก์ต้นฉบับ */
async function mirror(url, dest) {
  try {
    const have = await stat(dest).catch(() => null);
    if (have && have.size > 0) return { local: '/' + dest.replace(/\\/g, '/'), bytes: have.size };
    const head = await fetch(encodeURI(decodeURI(url)), { method: 'HEAD', headers: UA }).catch(() => null);
    const len = Number(head?.headers.get('content-length') || 0);
    if (len > MAX_LOCAL) return { bytes: len };
    const r = await fetch(encodeURI(decodeURI(url)), { headers: UA });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX_LOCAL) return { bytes: buf.length };
    await writeFile(dest, buf);
    return { local: '/' + dest.replace(/\\/g, '/'), bytes: buf.length };
  } catch (e) {
    console.warn('  mirror failed', url, e.message);
    return null;
  }
}

/* ภาพปกของ ปภ. เป็น PNG ขนาดถึง 2 MB แต่การ์ดแสดงแค่กว้าง ~320 px จึงย่อเป็น WebP กว้าง 480 px */
async function cover(url, dest) {
  try {
    if (await stat(dest).catch(() => null)) return '/' + dest;
    const r = await fetch(encodeURI(decodeURI(url)), { headers: UA });
    if (!r.ok) return url;
    await sharp(Buffer.from(await r.arrayBuffer())).resize({ width: 480, withoutEnlargement: true }).webp({ quality: 72 }).toFile(dest);
    return '/' + dest;
  } catch (e) {
    console.warn('  cover failed', url, e.message);
    return url;
  }
}

const ext = (u, dflt) => ((u.split('?')[0].match(/\.(png|jpe?g|webp|gif|pdf|docx?|pptx?|xlsx?|zip)$/i) || [])[1] || dflt).toLowerCase();

async function main() {
  await mkdir(join(OUT_DIR, 'thumb'), { recursive: true });
  await mkdir(join(OUT_DIR, 'files'), { recursive: true });
  const menus = [];
  const items = [];

  for (const m of MENUS) {
    const { name, items: raw } = await listMenu(m);
    menus.push({ id: m.id, name, url: `${SITE}${m.page}?id=${m.id}` });
    console.log(`${name}: ${raw.length}`);

    for (const it of raw) {
      if (SKIP.has(it.ID)) continue;
      let detail = it;
      if (m.kind === 'content') detail = (await getJson(`${API}content/${m.id}/${it.ID}?TypeMenu=MainMenu`)).data || it;

      const v = m.kind === 'videoes' ? video(it.VdoE) : video(detail.HTMLData);
      const files = [];
      for (const a of detail.attach || []) {
        const got = await mirror(a.url, join(OUT_DIR, 'files', `${a.ID}.${ext(a.FileName || a.url, 'pdf')}`));
        files.push({ name: a.FileName, size: a.FileSize, url: got?.local || a.url, local: !!got?.local });
      }

      let thumb = v?.yt ? `https://i.ytimg.com/vi/${v.yt}/mqdefault.jpg` : '';
      if (!thumb && it.Picture) thumb = await cover(it.Picture, join(OUT_DIR, 'thumb', `${it.ID}.webp`));

      const title = text(it.Subject);
      const by = text(it.Title);
      const kind = v ? 'video' : files.length ? 'pdf' : 'article';
      items.push({
        id: `${m.id}-${it.ID}`,
        menu: m.id,
        title,
        by,
        date: (it.CreateDate || '').slice(0, 10),
        aud: AUD[it.ID] || m.aud,
        kind,
        flood: FLOOD.test(title + ' ' + by),
        ...(v || {}),
        thumb,
        ...(m.kind === 'content' && kind !== 'video' ? { excerpt: text(detail.HTMLData).slice(0, 420) } : {}),
        ...(files.length ? { files } : {}),
        src: m.kind === 'content' ? `${SITE}cms/${m.id}?id=${it.ID}` : `${SITE}${m.page}?id=${m.id}`
      });
    }
  }

  const out = { synced_at: new Date().toISOString(), source: SITE, menus, items };
  await writeFile(OUT_JSON, JSON.stringify(out, null, 0).replace(/\},\{"id"/g, '},\n{"id"'));
  const local = items.flatMap(i => i.files || []).filter(f => f.local).length;
  console.log(`items ${items.length} · files kept on naraflood ${local} · written ${OUT_JSON}`);
}

main().catch(e => { console.error(e); process.exit(1); });
