/* js/announce.js · ป๊อปอัพประกาศ (รูปภาพเต็มจอ ปัดซ้าย-ขวาดูได้หลายรูป)
 * ใส่ในทุกหน้า: <script src="js/announce.js?v=4" defer></script>
 *
 * ป๊อปอัพมาจากฐานข้อมูล: เจ้าหน้าที่อัปโหลดรูปและตั้งเวลาที่ admin-upload.html#popup (supabase/schema-v13.sql)
 * หน้านี้เรียก popup_current() ได้เฉพาะป๊อปอัพที่อยู่ในช่วงวันเวลาที่ตั้งไว้
 *
 * กฎการโผล่ (แยกนับต่อป๊อปอัพ)
 *   • วันละไม่เกิน per_day ครั้งต่อเครื่อง/เบราว์เซอร์ (นับวันตามเวลาไทย ขึ้นวันใหม่ตอนเที่ยงคืน)
 *     จำ {วันที่, จำนวนครั้ง} ไว้ใน localStorage ตั้งแต่ตอนที่แสดง มือถือกับคอมเก็บแยกกัน
 *   • เปิดเว็บรอบเดียวกัน (แท็บเดิม) เห็นแล้วกดไปหน้าอื่นจะไม่ขึ้นซ้ำ (sessionStorage)
 *   • มีหลายป๊อปอัพพร้อมกัน รวมรูปไว้ในกล่องเดียว ปัดดูต่อกัน
 *   • ฐานข้อมูลล่ม/ออฟไลน์/ยังไม่ได้รัน schema-v13 → ไม่แสดงอะไร ไม่มี error
 *   • ปิดได้ด้วยปุ่ม ×, ปุ่ม "รับทราบ" (รูปสุดท้าย), แตะพื้นหลัง หรือกด Esc
 *
 * หน้า admin ใส่ <script ... data-manual> แล้วเรียก window.naraPopup.show(slides) เพื่อดูตัวอย่างได้
 */
(function () {
  'use strict';

  /* ค่าสาธารณะชุดเดียวกับ js/supabase-client.js (anon key ใส่ในหน้าเว็บได้ สิทธิ์จริงคุมด้วย RLS) */
  var SB_URL = 'https://tnvzeahfugmmrydtnsdv.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRudnplYWhmdWdtbXJ5ZHRuc2R2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM1NDUyNjksImV4cCI6MjA5OTEyMTI2OX0.r10_gbLUpB6XgIbZa7IO94vJ4LON3BGQF5J473EizLQ';
  var IMG_BASE = SB_URL + '/storage/v1/object/public/popups/';
  var KEY_PREFIX = 'naraflood.popup.';

  var manual = document.currentScript && document.currentScript.hasAttribute('data-manual');

  var FONT = '"Anuphan","Noto Sans Thai",Tahoma,sans-serif';
  var css =
    '.ann-back{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.78);display:flex;' +
      'align-items:center;justify-content:center;padding:max(10px,env(safe-area-inset-top)) 10px max(10px,env(safe-area-inset-bottom));' +
      'animation:annIn .18s ease-out}' +
    '.ann-box{position:relative;display:flex;flex-direction:column;align-items:center;gap:8px;width:min(560px,100%);max-height:100%}' +
    '.ann-track{display:flex;width:100%;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;' +
      'scrollbar-width:none;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;border-radius:10px}' +
    '.ann-track::-webkit-scrollbar{display:none}' +
    '.ann-slide{flex:0 0 100%;display:flex;align-items:center;justify-content:center;scroll-snap-align:center;scroll-snap-stop:always}' +
    '.ann-slide img{display:block;max-width:100%;max-height:calc(100vh - 130px);width:auto;height:auto;' +
      'border-radius:10px;background:#fff;box-shadow:0 10px 40px rgba(0,0,0,.5);user-select:none;-webkit-user-drag:none}' +
    '@supports (height:100dvh){.ann-slide img{max-height:calc(100dvh - 130px)}}' +
    '.ann-x{position:absolute;top:-8px;right:-8px;z-index:2;width:40px;height:40px;border-radius:50%;border:2px solid #fff;' +
      'background:#c62828;color:#fff;font:700 24px/1 system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;' +
      'box-shadow:0 2px 8px rgba(0,0,0,.4)}' +
    '.ann-hint{color:#fff;font:500 14px/1.3 ' + FONT + ';text-align:center;min-height:18px}' +
    '.ann-hint a{color:#ffe082}' +
    '.ann-bar{display:flex;align-items:center;justify-content:center;gap:10px;width:100%}' +
    '.ann-nav{width:44px;height:44px;flex:0 0 44px;border-radius:50%;border:0;background:rgba(255,255,255,.18);color:#fff;' +
      'font:700 26px/1 system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center}' +
    '.ann-nav:disabled{opacity:.3;cursor:default}' +
    '.ann-dots{display:flex;gap:7px;flex-wrap:wrap;justify-content:center;max-width:40%}' +
    '.ann-dots i{width:9px;height:9px;border-radius:50%;background:rgba(255,255,255,.4);transition:background .15s,transform .15s}' +
    '.ann-dots i.on{background:#fff;transform:scale(1.25)}' +
    '.ann-ok{min-width:132px;min-height:44px;padding:0 20px;border:0;border-radius:999px;background:#fff;color:#111;' +
      'font:600 16px/1 ' + FONT + ';cursor:pointer}' +
    '.ann-back button:focus-visible,.ann-back a:focus-visible{outline:3px solid #ffd54f;outline-offset:2px}' +
    '@keyframes annIn{from{opacity:0}to{opacity:1}}' +
    '@media (prefers-reduced-motion:reduce){.ann-back{animation:none}.ann-track{scroll-behavior:auto}}';

  /* slides: [{src, alt, w, h}] */
  function show(slides) {
    if (!slides || !slides.length || document.querySelector('.ann-back')) return;
    var st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);

    var N = slides.length;
    var back = document.createElement('div');
    back.className = 'ann-back';
    back.setAttribute('role', 'dialog');
    back.setAttribute('aria-modal', 'true');
    back.setAttribute('aria-label', 'ประกาศ');
    back.innerHTML =
      '<div class="ann-box">' +
        '<div class="ann-track" aria-roledescription="carousel"></div>' +
        '<button type="button" class="ann-x" aria-label="ปิดประกาศ">×</button>' +
        '<div class="ann-hint" aria-live="polite"></div>' +
        '<div class="ann-bar">' +
          '<button type="button" class="ann-nav ann-prev" aria-label="รูปก่อนหน้า">‹</button>' +
          '<div class="ann-dots" aria-hidden="true"></div>' +
          '<button type="button" class="ann-nav ann-next" aria-label="รูปถัดไป">›</button>' +
          '<button type="button" class="ann-ok"></button>' +
        '</div>' +
      '</div>';
    var track = back.querySelector('.ann-track');
    var dots = back.querySelector('.ann-dots');
    var hint = back.querySelector('.ann-hint');
    var prev = back.querySelector('.ann-prev');
    var next = back.querySelector('.ann-next');
    var ok = back.querySelector('.ann-ok');

    slides.forEach(function (s, i) {
      var sl = document.createElement('div');
      sl.className = 'ann-slide';
      sl.setAttribute('role', 'group');
      sl.setAttribute('aria-label', 'รูปที่ ' + (i + 1) + ' จาก ' + N);
      var img = document.createElement('img');
      img.alt = s.alt || '';
      if (s.w && s.h) { img.width = s.w; img.height = s.h; }
      img.decoding = 'async';
      img.draggable = false;
      if (i > 0) img.loading = 'lazy';
      img.src = s.src;
      sl.appendChild(img);
      track.appendChild(sl);
      dots.appendChild(document.createElement('i'));
    });
    if (N < 2) { prev.hidden = next.hidden = true; dots.hidden = true; }

    var cur = -1;
    function setCur(i) {
      if (i === cur) return;
      cur = i;
      for (var k = 0; k < N; k++) dots.children[k].className = k === i ? 'on' : '';
      prev.disabled = i === 0;
      next.disabled = i === N - 1;
      var last = i === N - 1;
      ok.textContent = last ? 'รับทราบ' : 'ถัดไป ›';
      hint.textContent = (N > 1 ? (i + 1) + '/' + N + ' · ' : '') + (last ? '' : 'ปัดซ้ายเพื่อดูต่อ · ');
      var a = document.createElement('a');
      a.href = slides[i].src; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'ดูภาพขนาดเต็ม';
      hint.appendChild(a);
    }
    function go(i) {
      i = Math.max(0, Math.min(N - 1, i));
      track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
      setCur(i);
    }
    var raf = 0;
    track.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        setCur(Math.round(track.scrollLeft / Math.max(1, track.clientWidth)));
      });
    }, { passive: true });
    setCur(0);

    var prevFocus = document.activeElement;
    var prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    function close() {
      document.removeEventListener('keydown', onKey, true);
      document.documentElement.style.overflow = prevOverflow;
      back.remove();
      st.remove();
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) {}
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
      else if (e.key === 'Tab') {   /* วนโฟกัสอยู่ในกล่อง */
        var f = Array.prototype.filter.call(back.querySelectorAll('button,a'), function (el) {
          return !el.disabled && !el.hidden && el.offsetParent !== null;
        });
        var first = f[0], lastEl = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastEl.focus(); }
        else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
      }
    }
    back.addEventListener('click', function (e) {
      if (e.target === back || e.target.closest('.ann-x')) close();
      else if (e.target.closest('.ann-prev')) go(cur - 1);
      else if (e.target.closest('.ann-next')) go(cur + 1);
      else if (e.target.closest('.ann-ok')) { if (cur >= N - 1) close(); else go(cur + 1); }
    });
    document.addEventListener('keydown', onKey, true);

    document.body.appendChild(back);
    ok.focus({ preventScroll: true });
  }

  /* แปลงแถวจาก popup_current() เป็นรายการรูป */
  function slidesOf(p) {
    var imgs = Array.isArray(p.images) ? p.images : [];
    return imgs.map(function (im, i) {
      return { src: IMG_BASE + im.path, w: im.w, h: im.h,
               alt: (p.title || 'ประกาศ') + (imgs.length > 1 ? ' (รูปที่ ' + (i + 1) + ' จาก ' + imgs.length + ')' : '') };
    });
  }

  window.naraPopup = { show: show, slidesOf: slidesOf, IMG_BASE: IMG_BASE };
  if (manual) return;

  /* วันที่วันนี้ตามเวลาไทย (UTC+7) เช่น "2026-11-27" ไม่ขึ้นกับโซนเวลาที่ตั้งในเครื่อง */
  function today() { return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10); }

  /* ป๊อปอัพนี้แสดงได้อีกไหม · ถ้าได้ คืนจำนวนครั้งที่เห็นแล้ววันนี้ */
  function seenToday(p) {
    var key = KEY_PREFIX + p.id;
    try { if (sessionStorage.getItem(key)) return -1; } catch (e) {}
    var n = 0;
    try {
      var rec = JSON.parse(localStorage.getItem(key) || 'null');
      if (rec && rec.d === today()) n = +rec.n || 0;
    } catch (e) {}
    return n < (+p.per_day || 1) ? n : -1;
  }
  function markSeen(p, n) {
    var key = KEY_PREFIX + p.id;
    try { localStorage.setItem(key, JSON.stringify({ d: today(), n: n + 1 })); } catch (e) {}
    try { sessionStorage.setItem(key, '1'); } catch (e) {}
  }

  function run(list) {
    if (!Array.isArray(list)) return;
    var slides = [];
    list.forEach(function (p) {
      if (!p || !(Date.parse(p.end_at) > Date.now())) return;
      var n = seenToday(p);
      if (n < 0) return;
      var s = slidesOf(p);
      if (!s.length) return;
      markSeen(p, n);
      slides = slides.concat(s);
    });
    if (!slides.length) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { show(slides); });
    else show(slides);
  }

  var ctl = window.AbortController ? new AbortController() : null;
  if (ctl) setTimeout(function () { ctl.abort(); }, 8000);
  fetch(SB_URL + '/rest/v1/rpc/popup_current', {
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY },
    signal: ctl ? ctl.signal : undefined
  }).then(function (r) { return r.ok ? r.json() : null; })
    .then(run)
    .catch(function () {});
})();
