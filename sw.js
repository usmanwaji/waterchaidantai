/* sw.js · Service Worker สำหรับ One Map ชายแดนใต้ (PWA + offline)
 * กลยุทธ์:
 *   • App shell (หน้า/สคริปต์/CSS ในโดเมนเดียวกัน) → stale-while-revalidate
 *   • การนำทาง (navigation) → network-first, ล้มเหลวใช้แคช, สุดท้าย index.html
 *   • ข้อมูล API (GET) → network-first แล้วเก็บชุดล่าสุดไว้ ใช้ตอนออฟไลน์ ("last good data")
 * เพิ่มเลขเวอร์ชันเมื่อแก้ไฟล์เพื่อบังคับอัปเดตแคช
 */
const VERSION = 'oms-v150';
const SHELL = 'shell-' + VERSION;
const RUNTIME = 'runtime-' + VERSION;

const SHELL_ASSETS = [
  'index.html','map.html','map.js?v=57','forecast.html','history.html','repeat.html',
  'sim.html','shelter.html','route.html','resources.html','admin.html',
  'check.html','alert.html','eoc.html','people.html','stats.html','learn.html',
  'js/criteria.js?v=6','js/thaiwater.js?v=4','js/dwr.js?v=1','js/tide.js?v=7','js/supabase-client.js?v=3','js/auth-ui.js?v=3','js/shelters_nwt.js','js/parking_nwt.js','js/hosts_nwt.js','js/ddpm_risk_data.js','js/ffr_risk_data.js?v=2','js/onwr-nara-subdistricts.geojson','js/rivers.js?v=5','js/leaflet-heat.js','js/pwa.js','js/ui.js','js/views.js?v=4',
  // ต้องใส่ ?v= ให้ตรงกับที่หน้าเว็บเรียกจริง เพราะแคชอ้างอิง URL เต็มรวม query string
  'js/tabbar.js?v=14','js/vendor/gsap.min.js?v=3.15.1','js/vendor/ScrollTrigger.min.js?v=3.15.1','js/motion.js?v=1','js/visits-widget.js?v=3','js/install.js?v=2','js/learn-lessons.js?v=1',
  'shared.css?v=21',
  'manifest.json','icon.svg','icon-512.png','icon-512-maskable.png'
];

/* ไลบรารีจาก CDN ที่ทุกหน้าแผนที่ต้องมี · ไม่เก็บไว้ หน้าอื่นเปิดตอนออฟไลน์ได้แต่สคริปต์พัง */
const CDN_ASSETS = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js','https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'
];

/* หน้าที่เก็บไว้สำหรับการนำทาง · shell เก็บชื่อเต็ม (map.html) แต่ Cloudflare ใช้ /map และลิงก์อาจมี ?query ต่อท้าย
   ลองหน้าที่เคยเปิดจริงก่อน (ใหม่กว่า) แล้วค่อยหน้าจาก shell */
async function cachedPage(url) {
  const name = url.pathname.replace(/^\/+|\/+$/g, '').replace(/\.html$/, '') || 'index';
  const c = await caches.open(SHELL);
  for (const u of [name === 'index' ? '/' : '/' + name, '/' + name + '.html']) {
    const hit = await c.match(u, {ignoreSearch: true});
    if (hit) return hit;
  }
}

/* Cloudflare Pages ส่ง /map.html ต่อไปที่ /map (308) — คำตอบที่ผ่านการ redirect มาแล้ว
   เบราว์เซอร์ไม่ยอมให้ใช้ตอบการนำทาง (หน้าออฟไลน์จะขึ้น error) จึงเก็บสำเนาที่ไม่มีธง redirected แทน */
function unredirect(res) {
  return res.redirected ? new Response(res.body, {status: res.status, statusText: res.statusText, headers: res.headers}) : res;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // เก็บทีละไฟล์ ไม่ให้ install ล้มถ้าบางไฟล์โหลดไม่ได้
    await Promise.allSettled([...SHELL_ASSETS, ...CDN_ASSETS].map(async a => {
      const res = await fetch(a);
      if (res.ok) await cache.put(a, unredirect(res));
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !k.endsWith(VERSION) && k !== 'thaiwater-data').map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

function isApiGet(url) {
  // ภาพสดกล้อง ปภ. (/api/webrtc/...frame.jpeg) ไม่เก็บแคช: เปลี่ยนทุกครั้งที่เปิด ถ้าเก็บจะสะสมไฟล์ภาพไม่รู้จบ
  if (/disaster\.go\.th\/api\/webrtc\//.test(url)) return false;
  // home-proxy: ข้อมูลรวมของหน้าแรก · เก็บชุดล่าสุดไว้ใช้ตอนออฟไลน์เหมือนแหล่งอื่น
  return /thaiwater\.net|open-meteo\.com|disaster\.go\.th|gistda\.or\.th|rid\.go\.th|dwr\.go\.th|supabase\.co|home-proxy\.[\w-]+\.workers\.dev/.test(url);
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // การนำทางหน้าเว็บ → network-first, fallback แคช/หน้าแรก
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const net = await fetch(req);
        // เก็บเฉพาะหน้าที่โหลดสำเร็จ — คำตอบแบบ redirect (/map.html → /map) ไม่เก็บ ไม่ให้ทับสำเนาที่ install เก็บไว้
        if (net.ok) { const c = await caches.open(SHELL); c.put(req, net.clone()); }
        return net;
      } catch (e) {
        return (await caches.match(req)) || (await cachedPage(url)) || (await caches.match('index.html')) ||
               new Response('ออฟไลน์', {status:503, headers:{'Content-Type':'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }

  // ข้อมูล API → network-first เก็บชุดล่าสุด
  // data/*.json ในโดเมนเดียวกัน (เช่น ศูนย์พักพิงที่ดึงจาก ปภ. วันละ 2 รอบ) → network-first เหมือน API ไม่ให้เห็นชุดเก่าจากแคชก่อน
  if (isApiGet(url.href) || (url.origin === self.location.origin && url.pathname.startsWith('/data/'))) {
    event.respondWith((async () => {
      try {
        const net = await fetch(req);
        if (net && net.ok) { const c = await caches.open(RUNTIME); c.put(req, net.clone()); }
        return net;
      } catch (e) {
        const cached = await caches.match(req);
        if (cached) return cached;
        return new Response(JSON.stringify({offline:true}), {status:503, headers:{'Content-Type':'application/json'}});
      }
    })());
    return;
  }

  // ไลบรารี CDN → เน็ตก่อน ออฟไลน์ใช้สำเนาจากตอนติดตั้ง
  if (CDN_ASSETS.includes(url.href)) {
    event.respondWith(fetch(req).catch(async () => (await caches.match(url.href)) || Response.error()));
    return;
  }

  // ทรัพยากรในโดเมนเดียวกัน (html/js/css) → stale-while-revalidate
  // คืนแคชทันทีเพื่อความเร็ว แต่ดึงเวอร์ชันใหม่มาอัปเดตแคชเบื้องหลังเสมอ → รอบหน้าจะได้ของใหม่
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME);
      const cached = await caches.match(req);
      const netFetch = fetch(req).then(net => { if (net && net.ok) cache.put(req, net.clone()); return net; }).catch(() => null);
      return cached || (await netFetch) || Response.error();
    })());
  }
});
