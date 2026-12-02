/* js/learn-admin.js · แท็บ "สื่อเรียนรู้" ของ admin-upload.html
 * ใช้ตัวแปรของหน้า admin-upload: sb, TOKEN, expired(), $, esc, when, setMsg
 * ต้องมี supabase/schema-v15.sql + v16 (ติดดาว) และ Edge Function learn-upload (DEPLOY.md ข้อ 2.4)
 *
 * ไฟล์: ขอ signed upload URL จาก learn-upload → อัปโหลดเข้า bucket learn-media → บันทึกรายการด้วย learn_media_add
 * ลิงก์: บันทึกรายการอย่างเดียว
 */
'use strict';
(function () {
  const BUCKET = 'learn-media';
  const MAX = 50 * 1024 * 1024;
  const AUD = { both: 'ทุกคน', public: 'ประชาชน', staff: 'เจ้าหน้าที่' };
  const KIND = { image: 'ภาพ', pdf: 'PDF', video: 'วิดีโอ', file: 'ไฟล์', link: 'ลิงก์' };
  const LESSONS = window.LEARN_LESSONS || [];
  let file = null;
  let loaded = false;
  let hasStar = null; /* ฐานข้อมูลมีคอลัมน์ starred หรือยัง (รู้หลังโหลดรายการที่มีอย่างน้อย 1 แถว) */

  /* แท็บสลับโดย selectTab() ใน js/popup-admin.js · โหลดรายการครั้งแรกที่เปิดแท็บนี้ (หรือเปิดหน้าด้วย #learn) */
  const learnTab = document.querySelector('.tabs [data-tab="learn"]');
  learnTab.addEventListener('click', () => { if (!loaded) { loaded = true; list(); } });

  /* ---------- ฟอร์ม ---------- */
  const mode = () => document.querySelector('input[name=lmMode]:checked').value;
  document.querySelectorAll('input[name=lmMode]').forEach(r => r.addEventListener('change', () => {
    $('lmDrop').classList.toggle('hide', mode() !== 'file');
    $('lmLinkRow').classList.toggle('hide', mode() !== 'link');
  }));

  function fillLessons() {
    const aud = $('lmAud').value;
    const keep = $('lmLesson').value;
    $('lmLesson').innerHTML = '<option value="">ไม่ผูกบทเรียน (แสดงในคลังสื่อ)</option>' +
      LESSONS.filter(l => aud === 'both' || l.aud === aud)
        .map(l => `<option value="${esc(l.id)}">${l.aud === 'staff' ? 'เจ้าหน้าที่' : 'ประชาชน'} · ${esc(l.title)}</option>`).join('');
    if ([...$('lmLesson').options].some(o => o.value === keep)) $('lmLesson').value = keep;
  }
  $('lmAud').addEventListener('change', fillLessons);
  fillLessons();

  function pick(f) {
    if (!f) return;
    file = f;
    $('lmFileName').textContent = `${f.name} · ${(f.size / 1048576).toFixed(1)} MB`;
    if (!$('lmTitle').value) $('lmTitle').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  }
  $('lmFile').addEventListener('change', e => { pick(e.target.files[0]); e.target.value = ''; });
  const drop = $('lmDrop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => pick(e.dataTransfer.files[0]));

  const kindOf = type => type.startsWith('image/') ? 'image' : type === 'application/pdf' ? 'pdf' : type.startsWith('video/') ? 'video' : 'file';
  function kindOfLink(u) {
    if (/youtu\.be\/|youtube\.com\//.test(u)) return 'video';
    if (/\.pdf(\?|$)/i.test(u)) return 'pdf';
    if (/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) return 'image';
    return 'link';
  }

  /* ภาพจากมือถือมักใหญ่ 5–15 MB ย่อด้านยาวเหลือ 2400 px เป็น WebP ก่อนอัปโหลด (คนดูบนมือถือโหลดเร็วขึ้นมาก) */
  async function shrink(f) {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size < 1.5 * 1048576) return f;
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.85));
      return blob && blob.size < f.size ? new File([blob], f.name.replace(/\.[^.]+$/, '') + '.webp', { type: 'image/webp' }) : f;
    } catch (e) { return f; }
  }

  async function call(body) {
    const { data, error } = await sb.functions.invoke('learn-upload', { body: { ...body, token: TOKEN } });
    if (!error) return data;
    let msg = error.message, code = '';
    try { const j = await error.context.json(); msg = j.error || msg; code = j.code || ''; } catch (e) {}
    const err = new Error(msg); err.code = code; throw err;
  }
  const notReady = e => /learn_media|learn-upload|not found|Failed to send|does not exist|could not find the function/i.test(e?.message || '');
  const READY_MSG = 'ฐานข้อมูลยังไม่ได้ติดตั้งระบบสื่อเรียนรู้ (ผู้ดูแลต้องรัน supabase/schema-v15.sql และ deploy ฟังก์ชัน learn-upload · DEPLOY.md ข้อ 2.4)';
  const STAR_MSG = 'ฐานข้อมูลยังไม่รองรับการติดดาว (ผู้ดูแลต้องรัน supabase/schema-v16.sql · DEPLOY.md ข้อ 2.4)';
  const noStar = e => /starred|learn_media_set_star/i.test(e?.message || '');

  $('lmForm').addEventListener('submit', async e => {
    e.preventDefault();
    const msg = $('lmMsg'), btn = $('lmSave'), prog = $('lmProg');
    const title = $('lmTitle').value.trim();
    if (title.length < 2) { setMsg(msg, 'err', 'ใส่ชื่อสื่ออย่างน้อย 2 ตัวอักษร'); return; }
    const item = {
      title, description: $('lmDesc').value.trim(), credit: $('lmCredit').value.trim(),
      aud: $('lmAud').value, lesson_id: $('lmLesson').value
    };
    if ($('lmStar').checked) item.starred = true;
    btn.disabled = true;
    try {
      if (mode() === 'link') {
        const url = $('lmUrl').value.trim();
        if (!/^https:\/\/\S+$/.test(url)) throw new Error('ลิงก์ต้องขึ้นต้นด้วย https://');
        Object.assign(item, { url, kind: kindOfLink(url) });
      } else {
        if (!file) throw new Error('ยังไม่ได้เลือกไฟล์');
        prog.classList.remove('hide'); prog.removeAttribute('value');
        setMsg(msg, 'info', 'กำลังเตรียมไฟล์…');
        const f = await shrink(file);
        if (f.size > MAX) throw new Error(`ไฟล์ใหญ่ ${(f.size / 1048576).toFixed(1)} MB เกิน 50 MB · ขึ้น YouTube หรือ Google Drive แล้วใช้แบบลิงก์แทน`);
        setMsg(msg, 'info', `กำลังอัปโหลด ${(f.size / 1048576).toFixed(1)} MB…`);
        const s = await call({ action: 'sign', type: f.type, size: f.size });
        const { error } = await sb.storage.from(BUCKET).uploadToSignedUrl(s.path, s.token, f, { contentType: f.type });
        if (error) throw error;
        Object.assign(item, { url: s.url, storage_path: s.path, size_bytes: f.size, kind: kindOf(f.type) });
      }
      const { error } = await sb.rpc('learn_media_add', { p_token: TOKEN, p_item: item });
      if (error) {
        if (item.storage_path) call({ action: 'remove-orphan', path: item.storage_path }).catch(() => {});
        throw error;
      }
      await list();
      if (item.starred && hasStar === false) setMsg(msg, 'err', `เผยแพร่ “${title}” แล้ว แต่ยังติดดาวไม่ได้ · ${STAR_MSG}`);
      else setMsg(msg, 'ok', `เผยแพร่ “${title}”${item.starred ? ' และติดดาวแล้ว' : 'แล้ว'} · ดูได้ที่หน้าสื่อเรียนรู้`);
      $('lmForm').reset(); file = null; $('lmFileName').textContent = 'แตะเพื่อเลือกไฟล์ หรือลากไฟล์มาวาง';
      $('lmDrop').classList.remove('hide'); $('lmLinkRow').classList.add('hide'); fillLessons();
    } catch (err) {
      if (expired(err)) return;
      setMsg(msg, 'err', noStar(err) ? STAR_MSG : notReady(err) ? READY_MSG : 'ไม่สำเร็จ: ' + err.message);
    } finally {
      btn.disabled = false; prog.classList.add('hide');
    }
  });

  /* ---------- รายการที่เผยแพร่แล้ว ---------- */
  async function list() {
    const tb = $('lmBody');
    const { data, error } = await sb.from('learn_media').select('*').order('created_at', { ascending: false }).limit(500);
    if (error) { tb.innerHTML = `<tr><td colspan="6" class="sub">${esc(notReady(error) ? READY_MSG : error.message)}</td></tr>`; return; }
    if (data.length) hasStar = 'starred' in data[0];
    tb.innerHTML = data.map(m => {
      const lesson = LESSONS.find(l => l.id === m.lesson_id);
      const pic = m.kind === 'image' ? `<img class="thumbs" src="${esc(m.url)}" alt="" loading="lazy">` : `<span class="lv low">${KIND[m.kind] || m.kind}</span>`;
      return `<tr><td>${pic}</td><td><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.title)}</a>${m.credit ? `<div class="sub">${esc(m.credit)}</div>` : ''}${m.size_bytes ? `<div class="sub">${(m.size_bytes / 1048576).toFixed(1)} MB</div>` : ''}</td>` +
        `<td>${AUD[m.aud] || m.aud}${lesson ? `<div class="sub">${esc(lesson.title)}</div>` : '<div class="sub">คลังสื่อ</div>'}</td><td class="sub">${when(m.created_at)}</td>` +
        `<td>${'starred' in m ? `<button class="starbtn" type="button" data-star="${m.id}" aria-pressed="${!!m.starred}" title="${m.starred ? 'เอาดาวออก' : 'ติดดาว · เนื้อหาสำคัญ'}" aria-label="ติดดาว ${esc(m.title)}">★</button>` : ''}</td>` +
        `<td><button class="btn ghost sm" type="button" data-del="${m.id}">ลบ</button></td></tr>`;
    }).join('') || '<tr><td colspan="6" class="sub">ยังไม่มีสื่อที่อัปโหลด · หน้าสื่อเรียนรู้แสดงบทเรียนและสื่อจากห้องสมุด ปภ. ตามปกติ</td></tr>';
  }
  if (location.hash === '#learn') { loaded = true; list(); }

  $('lmBody').addEventListener('click', async e => {
    const s = e.target.closest('[data-star]');
    if (s) {
      const on = s.getAttribute('aria-pressed') !== 'true';
      s.disabled = true;
      const { error } = await sb.rpc('learn_media_set_star', { p_token: TOKEN, p_id: +s.dataset.star, p_starred: on });
      s.disabled = false;
      if (error) { if (!expired(error)) alert(noStar(error) || notReady(error) ? STAR_MSG : 'ติดดาวไม่สำเร็จ: ' + error.message); return; }
      s.setAttribute('aria-pressed', on);
      s.title = on ? 'เอาดาวออก' : 'ติดดาว · เนื้อหาสำคัญ';
      return;
    }
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (!confirm('ลบสื่อนี้ออกจากหน้าสื่อเรียนรู้? ไฟล์ที่อัปโหลดจะถูกลบด้วย กู้คืนไม่ได้')) return;
    b.disabled = true;
    try { await call({ action: 'remove', id: +b.dataset.del }); list(); }
    catch (err) {
      b.disabled = false;
      if (expired(err)) return;
      alert(notReady(err) ? READY_MSG : 'ลบไม่สำเร็จ: ' + err.message);
    }
  });
})();
