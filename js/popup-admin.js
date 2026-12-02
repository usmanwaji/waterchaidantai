/* js/popup-admin.js · แท็บ "ป๊อปอัพประกาศ" ในหน้า admin-upload.html
 * ใช้ตัวแปร/ฟังก์ชันจากสคริปต์หลักของหน้า: sb, TOKEN, expired(), esc(), $(), setMsg(), when()
 * ฐานข้อมูล: supabase/schema-v14.sql · ตัวแสดงผลในหน้าเว็บ: js/announce.js (ใช้ดูตัวอย่างด้วย)
 *
 * ขั้นตอนเผยแพร่: ย่อรูปในเครื่อง → popup_upload_paths() ขอชื่อไฟล์ (ตรวจรหัส) → อัปโหลดเข้า Storage "popups"
 *                → popup_create() บันทึกช่วงเวลาและจำนวนครั้งต่อวัน
 */
(function () {
  'use strict';

  var MAX_IMAGES = 10;
  var MAX_SIDE = 1800;          /* ด้านยาวสุดหลังย่อ (px) · พอให้อ่านตัวหนังสือในหนังสือราชการได้ */
  var MAX_INPUT = 30 * 1048576; /* ไฟล์ต้นฉบับใหญ่กว่านี้ไม่รับ */
  var MAX_UPLOAD = 5 * 1048576; /* ตรงกับ file_size_limit ของ bucket */
  var H7 = 7 * 3600000;
  var BUCKET = 'popups';

  var IMGS = [];   /* รูปใหม่ที่เลือกไว้: {blob, url, w, h, ext, name} */
  var EDIT = null; /* แถวที่กำลังแก้ (จาก popup_list) */
  var LIST = [];
  var busy = false;

  /* ---------- เวลาไทย <-> ช่อง datetime-local ---------- */
  function toInput(ms) { return new Date(ms + H7).toISOString().slice(0, 16); }
  function fromInput(v) { return v ? Date.parse(v + ':00+07:00') : NaN; }

  /* ---------- แท็บ ---------- */
  function selectTab(name) {
    document.querySelectorAll('.tabs [data-tab]').forEach(function (b) {
      var on = b.dataset.tab === name;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      $('tab-' + b.dataset.tab).classList.toggle('hide', !on);
    });
    try { history.replaceState(null, '', name === 'ffr' ? location.pathname + location.search : '#' + name); } catch (e) {}
  }
  document.querySelectorAll('.tabs [data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { selectTab(b.dataset.tab); });
  });
  selectTab({ '#popup': 'popup', '#learn': 'learn' }[location.hash] || 'ffr');

  function clearMsg() { var m = $('ppMsg'); m.className = ''; m.textContent = ''; }

  /* ---------- ข้อความผิดพลาดให้อ่านรู้เรื่อง ---------- */
  function noSchema(e) {
    return /popup_\w+|could not find the function|bucket not found|does not exist/i.test((e && e.message) || '');
  }
  function errText(e) {
    var m = (e && e.message) || String(e || '');
    if (noSchema(e)) return 'ฐานข้อมูลยังไม่ได้ติดตั้งระบบป๊อปอัพ (ผู้ดูแลต้องรัน supabase/schema-v14.sql)';
    if (/popups_time_ck/.test(m)) return 'เวลาหยุดแสดงต้องหลังเวลาเริ่มแสดง';
    if (/popups_per_day_ck/.test(m)) return 'จำนวนครั้งต่อวันต้องอยู่ระหว่าง 1–10';
    if (/row-level security|unauthorized|403/i.test(m)) return 'อัปโหลดรูปไม่ได้ (สิทธิ์อัปโหลดหมดอายุ ลองกดเผยแพร่ใหม่)';
    if (/exceeded the maximum allowed size|payload too large|413/i.test(m)) return 'รูปใหญ่เกิน 5 MB';
    if (/failed to fetch|network/i.test(m)) return 'เชื่อมต่ออินเทอร์เน็ตไม่ได้';
    return m;
  }
  function fail(error, el) {
    if (expired(error)) return;
    setMsg(el || $('ppMsg'), 'err', errText(error));
  }

  /* ---------- ย่อรูปในเครื่อง ---------- */
  function decode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file).catch(function () { return decodeImg(file); });
    }
    return decodeImg(file);
  }
  function decodeImg(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { res(im); setTimeout(function () { URL.revokeObjectURL(u); }, 0); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('อ่านรูปไม่ได้')); };
      im.src = u;
    });
  }
  function toBlob(canvas, type, q) {
    return new Promise(function (res) { canvas.toBlob(res, type, q); });
  }
  async function shrink(file) {
    var src = await decode(file);
    var w0 = src.width || src.naturalWidth, h0 = src.height || src.naturalHeight;
    if (!w0 || !h0) throw new Error('อ่านขนาดรูปไม่ได้');
    var k = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    var w = Math.round(w0 * k), h = Math.round(h0 * k);
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);   /* PNG โปร่งใสให้พื้นขาว */
    g.drawImage(src, 0, 0, w, h);
    if (src.close) src.close();
    var blob = await toBlob(c, 'image/webp', 0.85);
    if (!blob || blob.type !== 'image/webp') blob = await toBlob(c, 'image/jpeg', 0.88);   /* Safari รุ่นเก่าเข้ารหัส webp ไม่ได้ */
    if (!blob) throw new Error('แปลงรูปไม่สำเร็จ');
    /* รูปเล็กอยู่แล้วและไฟล์เดิมเล็กกว่า → ใช้ไฟล์เดิม */
    var EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
    if (k === 1 && EXT[file.type] && file.size <= blob.size && file.size <= MAX_UPLOAD) blob = file;
    if (blob.size > MAX_UPLOAD) throw new Error('รูปใหญ่เกิน 5 MB หลังย่อแล้ว');
    return { blob: blob, url: URL.createObjectURL(blob), w: w, h: h, ext: EXT[blob.type], name: file.name };
  }

  async function addFiles(files) {
    if (EDIT || busy) return;
    files = Array.prototype.slice.call(files || []);
    if (!files.length) return;
    var skipped = [];
    setMsg($('ppMsg'), 'info', 'กำลังย่อรูป…');
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (IMGS.length >= MAX_IMAGES) { skipped.push(f.name + ' (เกิน ' + MAX_IMAGES + ' รูป)'); continue; }
      if (!/^image\//.test(f.type)) { skipped.push(f.name + ' (ไม่ใช่ไฟล์รูป)'); continue; }
      if (f.size > MAX_INPUT) { skipped.push(f.name + ' (ใหญ่เกิน 30 MB)'); continue; }
      try { IMGS.push(await shrink(f)); renderThumbs(); }
      catch (e) { skipped.push(f.name + ' (' + e.message + ')'); }
    }
    if (skipped.length) setMsg($('ppMsg'), 'err', 'ข้ามไฟล์: ' + skipped.join(' · '));
    else clearMsg();
    renderThumbs();
  }

  function renderThumbs() {
    var box = $('ppThumbs');
    box.innerHTML = '';
    var items = EDIT ? (EDIT.images || []).map(function (im) { return { url: window.naraPopup.IMG_BASE + im.path, w: im.w, h: im.h }; }) : IMGS;
    items.forEach(function (it, i) {
      var d = document.createElement('div');
      d.className = 'pp-thumb';
      d.innerHTML = '<img alt=""><div class="ord">' +
        (EDIT ? '<span style="margin:auto">รูปที่ ' + (i + 1) + '</span>' :
          '<button type="button" data-mv="-1" aria-label="เลื่อนไปก่อน">‹</button><span>' + (i + 1) + '</span>' +
          '<button type="button" data-mv="1" aria-label="เลื่อนไปหลัง">›</button>') +
        '</div>' + (EDIT ? '' : '<button type="button" class="rm" aria-label="เอารูปนี้ออก">×</button>');
      d.querySelector('img').src = it.url;
      d.title = (it.name ? it.name + ' · ' : '') + it.w + '×' + it.h + (it.blob ? ' · ' + Math.round(it.blob.size / 1024) + ' KB' : '');
      if (!EDIT) {
        d.querySelector('[data-mv="-1"]').disabled = i === 0;
        d.querySelector('[data-mv="1"]').disabled = i === items.length - 1;
        d.addEventListener('click', function (e) {
          var b = e.target.closest('button');
          if (!b || busy) return;
          if (b.classList.contains('rm')) { URL.revokeObjectURL(IMGS[i].url); IMGS.splice(i, 1); }
          else {
            var j = i + (+b.dataset.mv);
            if (j < 0 || j >= IMGS.length) return;
            var t = IMGS[i]; IMGS[i] = IMGS[j]; IMGS[j] = t;
          }
          renderThumbs();
        });
      }
      box.appendChild(d);
    });
    $('ppDrop').classList.toggle('hide', !!EDIT || IMGS.length >= MAX_IMAGES);
    $('ppImgLocked').classList.toggle('hide', !EDIT);
  }

  /* ---------- ฟอร์ม ---------- */
  function defaults() {
    var now = Date.now();
    var start = Math.floor(now / 60000) * 60000;    /* เริ่มทันที (ปัดลงเป็นนาที) */
    var endDay = new Date(start + H7 + 2 * 86400000).toISOString().slice(0, 10);
    $('ppStart').value = toInput(start);
    $('ppEnd').value = endDay + 'T23:00';
    $('ppPerDay').value = 1;
  }
  function readForm() {
    var f = {
      title: $('ppTitle').value.trim(),
      start: fromInput($('ppStart').value),
      end: fromInput($('ppEnd').value),
      perDay: +$('ppPerDay').value,
      active: $('ppActive').checked,
      note: $('ppNote').value.trim() || null
    };
    f.problem =
      f.title.length < 2 ? ['ppTitle', 'กรุณาใส่หัวข้อ'] :
      (!EDIT && !IMGS.length) ? ['ppFile', 'กรุณาเลือกรูปอย่างน้อย 1 รูป'] :
      isNaN(f.start) ? ['ppStart', 'กรุณาใส่วันเวลาเริ่มแสดง'] :
      isNaN(f.end) ? ['ppEnd', 'กรุณาใส่วันเวลาหยุดแสดง'] :
      f.end <= f.start ? ['ppEnd', 'เวลาหยุดแสดงต้องหลังเวลาเริ่มแสดง'] :
      f.end <= Date.now() ? ['ppEnd', 'เวลาหยุดแสดงผ่านไปแล้ว'] :
      !(f.perDay >= 1 && f.perDay <= 10 && Math.floor(f.perDay) === f.perDay) ? ['ppPerDay', 'จำนวนครั้งต่อวันต้องเป็นเลข 1–10'] :
      null;
    return f;
  }
  function summary() {
    var f = readForm();
    if (isNaN(f.start) || isNaN(f.end) || f.end <= f.start) { $('ppWhen').textContent = ''; return; }
    var days = Math.round((f.end - f.start) / 86400000 * 10) / 10;
    $('ppWhen').textContent = 'แสดง ' + when(f.start) + ' – ' + when(f.end) + ' (ประมาณ ' + days + ' วัน)' +
      (f.perDay >= 1 ? ' · ไม่เกินวันละ ' + f.perDay + ' ครั้งต่อคน' : '');
  }
  ['ppStart', 'ppEnd', 'ppPerDay'].forEach(function (id) { $(id).addEventListener('input', summary); });

  function resetForm() {
    IMGS.forEach(function (it) { URL.revokeObjectURL(it.url); });
    IMGS = []; EDIT = null;
    $('ppTitle').value = ''; $('ppNote').value = ''; $('ppActive').checked = true;
    $('ppFormTitle').textContent = 'สร้างป๊อปอัพใหม่';
    $('ppSave').textContent = 'เผยแพร่';
    $('ppCancel').classList.add('hide');
    $('ppActiveRow').classList.add('hide');
    defaults(); renderThumbs(); summary();
  }
  function startEdit(p) {
    resetForm();
    EDIT = p;
    $('ppFormTitle').textContent = 'แก้ไขป๊อปอัพ #' + p.id;
    $('ppTitle').value = p.title || '';
    $('ppNote').value = p.note || '';
    $('ppStart').value = toInput(Date.parse(p.start_at));
    $('ppEnd').value = toInput(Date.parse(p.end_at));
    $('ppPerDay').value = p.per_day;
    $('ppActive').checked = !!p.active;
    $('ppActiveRow').classList.remove('hide');
    $('ppSave').textContent = 'บันทึกการแก้ไข';
    $('ppCancel').classList.remove('hide');
    clearMsg();
    renderThumbs(); summary();
    $('ppForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function previewSlides() {
    var title = $('ppTitle').value.trim() || 'ประกาศ';
    if (EDIT) return window.naraPopup.slidesOf({ title: title, images: EDIT.images });
    return IMGS.map(function (it) { return { src: it.url, w: it.w, h: it.h, alt: title }; });
  }

  async function save() {
    if (busy) return;
    var f = readForm();
    if (f.problem) { setMsg($('ppMsg'), 'err', f.problem[1]); var el = $(f.problem[0]); if (el && el.focus) el.focus(); return; }
    var btn = $('ppSave');
    busy = true; btn.disabled = true;
    try {
      if (EDIT) {
        setMsg($('ppMsg'), 'info', 'กำลังบันทึก…');
        var r = await sb.rpc('popup_update', { p_token: TOKEN, p_id: EDIT.id, p_title: f.title,
          p_start: new Date(f.start).toISOString(), p_end: new Date(f.end).toISOString(),
          p_per_day: f.perDay, p_active: f.active, p_note: f.note });
        if (r.error) return fail(r.error);
        var id = EDIT.id;
        resetForm();
        setMsg($('ppMsg'), 'ok', 'บันทึกการแก้ไขป๊อปอัพ #' + id + ' แล้ว (ผู้ชมเห็นค่าใหม่เมื่อเปิดหน้าเว็บครั้งถัดไป)');
      } else {
        if (!confirm('เผยแพร่ป๊อปอัพ "' + f.title + '" ' + IMGS.length + ' รูป\nแสดง ' + when(f.start) + ' – ' + when(f.end) +
                     '\nวันละไม่เกิน ' + f.perDay + ' ครั้งต่อคน?')) return;
        setMsg($('ppMsg'), 'info', 'กำลังขอสิทธิ์อัปโหลด…');
        var pr = await sb.rpc('popup_upload_paths', { p_token: TOKEN, p_exts: IMGS.map(function (it) { return it.ext; }) });
        if (pr.error) return fail(pr.error);
        var paths = pr.data || [];
        for (var i = 0; i < IMGS.length; i++) {
          setMsg($('ppMsg'), 'info', 'กำลังอัปโหลดรูป ' + (i + 1) + '/' + IMGS.length + '…');
          var up = await sb.storage.from(BUCKET).upload(paths[i], IMGS[i].blob,
            { contentType: IMGS[i].blob.type, cacheControl: '31536000', upsert: false });
          if (up.error) return fail(up.error);
        }
        setMsg($('ppMsg'), 'info', 'กำลังบันทึก…');
        var images = IMGS.map(function (it, k) { return { path: paths[k], w: it.w, h: it.h }; });
        var cr = await sb.rpc('popup_create', { p_token: TOKEN, p_title: f.title, p_images: images,
          p_start: new Date(f.start).toISOString(), p_end: new Date(f.end).toISOString(),
          p_per_day: f.perDay, p_note: f.note });
        if (cr.error) return fail(cr.error);
        var live = f.start <= Date.now();
        resetForm();
        setMsg($('ppMsg'), 'ok', 'เผยแพร่ป๊อปอัพ #' + cr.data + ' แล้ว · ' +
          (live ? 'ผู้ชมจะเห็นเมื่อเปิดหน้าเว็บครั้งถัดไป' : 'จะเริ่มแสดง ' + when(f.start)));
      }
      load();
    } finally {
      busy = false; btn.disabled = false;
    }
  }

  /* ---------- รายการ ---------- */
  function status(p) {
    var now = Date.now();
    if (!p.active) return ['off', 'ปิดอยู่'];
    if (Date.parse(p.start_at) > now) return ['wait', 'รอแสดง'];
    if (Date.parse(p.end_at) <= now) return ['end', 'หมดเวลา'];
    return ['on', 'กำลังแสดง'];
  }
  async function load() {
    var tb = $('ppBody');
    var r = await sb.rpc('popup_list', { p_token: TOKEN });
    if (r.error) {
      if (!expired(r.error)) tb.innerHTML = '<tr><td colspan="6">' + esc(errText(r.error)) + '</td></tr>';
      return;
    }
    LIST = r.data || [];
    tb.innerHTML = LIST.map(function (p, i) {
      var s = status(p), imgs = p.images || [];
      return '<tr><td><div class="pp-mini">' + imgs.slice(0, 3).map(function (im) {
          return '<img loading="lazy" alt="" src="' + esc(window.naraPopup.IMG_BASE + im.path) + '">';
        }).join('') + (imgs.length > 3 ? '<span class="sub">+' + (imgs.length - 3) + '</span>' : '') + '</div></td>' +
        '<td>' + esc(p.title) + '<div class="sub">#' + p.id + ' · ' + imgs.length + ' รูป' + (p.note ? ' · ' + esc(p.note) : '') + '</div></td>' +
        '<td style="white-space:nowrap">' + when(p.start_at) + '<br>– ' + when(p.end_at) + '</td>' +
        '<td class="num">' + p.per_day + '</td>' +
        '<td><span class="st ' + s[0] + '">' + s[1] + '</span></td>' +
        '<td><div class="acts">' +
          '<button class="btn ghost sm" data-act="view" data-i="' + i + '">ดู</button>' +
          '<button class="btn ghost sm" data-act="edit" data-i="' + i + '">แก้ไข</button>' +
          '<button class="btn ghost sm" data-act="toggle" data-i="' + i + '">' + (p.active ? 'ปิด' : 'เปิด') + '</button>' +
          '<button class="btn ghost sm" data-act="del" data-i="' + i + '">ลบ</button>' +
        '</div></td></tr>';
    }).join('') || '<tr><td colspan="6" class="sub">ยังไม่มีป๊อปอัพ</td></tr>';
  }
  $('ppBody').addEventListener('click', async function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var p = LIST[+b.dataset.i];
    if (!p) return;
    var act = b.dataset.act, r;
    if (act === 'view') { window.naraPopup.show(window.naraPopup.slidesOf(p)); return; }
    if (act === 'edit') { startEdit(p); return; }
    if (act === 'toggle') {
      b.disabled = true;
      r = await sb.rpc('popup_set_active', { p_token: TOKEN, p_id: p.id, p_active: !p.active });
      b.disabled = false;
      if (r.error) { if (!expired(r.error)) alert('ไม่สำเร็จ: ' + errText(r.error)); return; }
      load(); return;
    }
    if (act === 'del') {
      if (!confirm('ลบป๊อปอัพ "' + p.title + '" และรูปทั้งหมดของป๊อปอัพนี้? ลบแล้วกู้คืนไม่ได้')) return;
      b.disabled = true;
      r = await sb.rpc('popup_delete', { p_token: TOKEN, p_id: p.id });
      if (r.error) { b.disabled = false; if (!expired(r.error)) alert('ไม่สำเร็จ: ' + errText(r.error)); return; }
      if (r.data && r.data.length) await sb.storage.from(BUCKET).remove(r.data);   /* ลบไฟล์รูป (ไม่สำเร็จก็ไม่เป็นไร ป๊อปอัพหายแล้ว) */
      if (EDIT && EDIT.id === p.id) resetForm();
      load();
    }
  });

  /* ---------- ปุ่ม / ลากวาง ---------- */
  $('ppFile').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; });
  var drop = $('ppDrop');
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });
  $('ppPreview').addEventListener('click', function () {
    var s = previewSlides();
    if (!s.length) { setMsg($('ppMsg'), 'err', 'ยังไม่มีรูปให้ดูตัวอย่าง'); return; }
    window.naraPopup.show(s);
  });
  $('ppSave').addEventListener('click', save);
  $('ppCancel').addEventListener('click', function () { resetForm(); clearMsg(); });

  resetForm();

  window.popupAdmin = {
    enter: function () { load(); },
    reset: function () { resetForm(); clearMsg(); $('ppBody').innerHTML = ''; }
  };
  /* หน้าเข้าสู่ระบบเสร็จก่อนไฟล์นี้โหลด */
  if (!$('app').classList.contains('hide') && TOKEN) load();
})();
