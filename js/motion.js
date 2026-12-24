/* js/motion.js · ภาพเคลื่อนไหวหน้าแรกด้วย GSAP (js/vendor/gsap.min.js + ScrollTrigger.min.js, GSAP 3.15.1)
 * GSAP ฟรีทั้งชุดรวมปลั๊กอิน ตามเงื่อนไข https://gsap.com/standard-license (ใช้บนเว็บได้ รวมเชิงพาณิชย์)
 *
 * ใส่เฉพาะที่ช่วยให้อ่านค่าได้ ไม่ใช่ของประดับ:
 *   • ระดับน้ำในภาพแม่น้ำของฮีโร่ ค่อย ๆ ขึ้น/ลงไปถึงระดับจริง
 *   • ตัวเลข (ระดับน้ำเทียบตลิ่ง, จำนวนสถานีขึ้น/ลด/ทรงตัว) นับจากค่าเดิมไปค่าใหม่ ให้เห็นว่าค่าเปลี่ยน
 *   • คำสถานะในหัวข้อ (ปกติ/เฝ้าระวัง/...) เด้งเบา ๆ เมื่อเปลี่ยน
 *   • การ์ดที่อยู่ใต้จอค่อย ๆ โผล่ขึ้นเมื่อเลื่อนลงมาถึง
 *
 * ปลอดภัยไว้ก่อน: ไม่มี GSAP หรือผู้ใช้ตั้ง "ลดการเคลื่อนไหว" → ทุกฟังก์ชันตั้งค่าตรง ๆ ทันที
 * หน้าเว็บเรียกผ่าน window.NFM (ถ้ายังไม่มี หน้าเว็บตั้งค่าเองแบบเดิม)
 */
(function(){
  'use strict';
  const G = window.gsap;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const on = !!G && !reduce;

  const NFM = window.NFM = {
    on,
    /* นับตัวเลขจากค่าที่แสดงอยู่ไปค่าใหม่ · v=null แสดง empty · ค่าแรกไม่นับจาก 0 (ระดับน้ำ 0 = ถึงตลิ่ง อ่านผิดความหมาย)
       แต่ค่อย ๆ จางเข้าแทน · fromZero=true สำหรับจำนวนนับ (เช่น จำนวนสถานี) */
    num(el, v, fmt, opt){
      if(!el) return;
      opt = opt || {};
      const empty = opt.empty == null ? '–' : opt.empty;
      if(el._nfTw) { el._nfTw.kill(); el._nfTw = null; }
      if(v == null || !isFinite(v)){ el._nfV = null; el.textContent = empty; return; }
      const prev = el._nfV;
      el._nfV = v;
      if(!on){ el.textContent = fmt(v); return; }
      if(prev == null && !opt.fromZero){
        el.textContent = fmt(v);
        G.fromTo(el, {autoAlpha:0, y:6}, {autoAlpha:1, y:0, duration:.45, ease:'power2.out', clearProps:'transform,opacity,visibility'});
        return;
      }
      const from = prev == null ? 0 : prev;
      if(from === v){ el.textContent = fmt(v); return; }
      const o = {v: from};
      el._nfTw = G.to(o, {v, duration: opt.dur || .9, ease:'power2.out',
        onUpdate(){ el.textContent = fmt(o.v); },
        onComplete(){ el.textContent = fmt(v); el._nfTw = null; }});
    },
    /* ระดับน้ำในภาพฮีโร่: y ในหน่วยของ viewBox (ดู renderHero) */
    water(g, y){
      if(!g) return;
      const t = `translate(0,${y.toFixed(1)})`;
      if(!on){ g.setAttribute('transform', t); return; }
      G.to(g, {attr:{transform:t}, duration:1.8, ease:'power2.inOut', overwrite:true});
    }
  };

  if(!on) return;
  if(window.ScrollTrigger) G.registerPlugin(window.ScrollTrigger);

  /* คำสถานะในหัวข้อเด้งเบา ๆ เมื่อข้อความเปลี่ยน (หน้าเว็บเปลี่ยนข้อความเอง ที่นี่แค่สังเกต) */
  const word = document.getElementById('heroWord');
  if(word && 'MutationObserver' in window){
    let last = word.textContent;
    new MutationObserver(() => {
      const t = word.textContent;
      if(t === last) return;
      last = t;
      G.fromTo(word, {scale:.9, autoAlpha:.4}, {scale:1, autoAlpha:1, duration:.5, ease:'back.out(2)', overwrite:true,
        transformOrigin:'0% 60%', clearProps:'transform,opacity,visibility'});
    }).observe(word, {childList:true, characterData:true, subtree:true});
  }

  /* การ์ดโผล่เมื่อเลื่อนถึง · ซ่อนเฉพาะใบที่ยังอยู่ใต้จอตอนเริ่ม ใบที่เห็นอยู่แล้วไม่แตะ (ไม่กะพริบ) */
  const ST = window.ScrollTrigger;
  const content = document.getElementById('content');
  if(!ST || !content) return;
  const revealAll = () => document.querySelectorAll('.nfm-wait').forEach(c => {
    c.classList.remove('nfm-wait'); G.set(c, {clearProps:'transform,opacity'});
  });
  try{
    ST.config({ignoreMobileResize:true});
    const vh = window.innerHeight;
    const cards = [...content.querySelectorAll(':scope > .card:not([hidden])')]
      .filter(c => c.getBoundingClientRect().top > vh * .92);
    if(!cards.length) return;
    cards.forEach(c => c.classList.add('nfm-wait'));
    // ซ่อนด้วย opacity อย่างเดียว (ไม่ใช้ visibility) ลิงก์/ปุ่มในการ์ดยังกด Tab ไปถึงและโปรแกรมอ่านหน้าจอยังอ่านได้
    G.set(cards, {opacity:0, y:28});
    const show = els => G.to(els, {opacity:1, y:0, duration:.55, ease:'power2.out', stagger:.08, overwrite:true,
      onComplete(){ els.forEach(c => c.classList.remove('nfm-wait')); G.set(els, {clearProps:'transform,opacity'}); }});
    ST.batch(cards, {start:'top 92%', once:true, onEnter: show});
    // กด Tab เข้าไปในการ์ดที่ยังไม่โผล่ → แสดงทันที
    content.addEventListener('focusin', e => {
      const c = e.target.closest && e.target.closest('.nfm-wait');
      if(c) show([c]);
    });
    /* การ์ดสูงขึ้นเมื่อข้อมูลโหลดเสร็จ ตำแหน่งจุดเริ่มต้องคำนวณใหม่ */
    if('ResizeObserver' in window){
      let tid = 0;
      new ResizeObserver(() => { clearTimeout(tid); tid = setTimeout(() => ST.refresh(), 250); }).observe(content);
    }
    /* พิมพ์หน้า/บันทึก PDF: แสดงทุกการ์ด */
    addEventListener('beforeprint', revealAll);
  }catch(e){
    console.error('motion', e);
    revealAll();
  }
})();
