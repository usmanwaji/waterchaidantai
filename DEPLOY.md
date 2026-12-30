# DEPLOY — waterchaidantai (One Map ชายแดนใต้)

ขั้นตอน deploy: **(1) เว็บหน้าเว็บ → Cloudflare Pages** · **(2) ฐานข้อมูล → Supabase (schema v6–v8)** · **(3) แจ้งเตือน → Telegram + Edge Function** · **(4) ถามตอบ → LINE OA + Edge Function `line-webhook`**

Project ref (Supabase): `tnvzeahfugmmrydtnsdv`
Site: https://naraflood.com/

---

## 1) เว็บหน้าเว็บ (Cloudflare Pages)

หน้าเว็บทั้งหมดเป็น static — push ขึ้น branch `main` แล้ว GitHub Actions จะอัปโหลดขึ้น Cloudflare Pages ให้อัตโนมัติ (ไม่มีขั้น build)
ตัว deploy อยู่ที่ `.github/workflows/cloudflare-pages.yml` — คัดเฉพาะไฟล์หน้าเว็บ (ไม่เอา `*.md`, `*.worker.js`, `supabase/`, `telerid-scraper/`, `play-store/`) แล้วส่งด้วย `wrangler pages deploy`

```bash
cd "Dashboard อุทกภัย"
git add -A
git commit -m "update"
git push origin main      # ต้องล็อกอิน GitHub (Credential Manager หรือ Personal Access Token)
```

รอ ~1 นาที เว็บอัปเดตที่ลิงก์ด้านบน · ดูสถานะได้ที่ GitHub → แท็บ **Actions → Deploy to Cloudflare Pages** หรือ dash.cloudflare.com → **Workers & Pages → naraflood → Deployments**  
deploy ซ้ำโดยไม่ต้อง push: Actions → Deploy to Cloudflare Pages → **Run workflow**  
PWA/Service Worker ทำงานเฉพาะบน https (Cloudflare Pages เป็น https อยู่แล้ว)

### 1.0) ตั้งค่า Cloudflare Pages ครั้งแรก (ทำครั้งเดียว)

1. **สร้าง API token ให้ GitHub Actions** — dash.cloudflare.com → รูปโปรไฟล์ → **My Profile → API Tokens → Create Token → Create Custom Token**
   - Token name: `github-actions-pages`
   - Permissions: **Account → Cloudflare Pages → Edit** (แค่สิทธิ์เดียวพอ)
   - Account Resources: Include → บัญชีของเรา → **Continue to summary → Create Token** แล้วคัดลอก token (แสดงครั้งเดียว)
2. **ใส่ token ใน GitHub** — repo → **Settings → Secrets and variables → Actions → New repository secret**
   → Name: `CLOUDFLARE_API_TOKEN` · Secret: token จากข้อ 1 → Add secret
   แล้วไปที่ **Actions → Deploy to Cloudflare Pages → Run workflow** (branch `main`)
   - รอบแรก workflow จะสร้างโปรเจกต์ `naraflood` ให้เอง แล้ว deploy → เปิด `https://naraflood.pages.dev` ดูว่าหน้าแรกและแผนที่ขึ้นปกติ
   - **ห้าม** กด Import an existing Git repository / Connect to Git ใน Cloudflare — จะ deploy ซ้อนกับ Actions และ build ตาม branch `cam`
     ที่ตัวดึงข้อมูล telerid push ทุกไม่กี่นาทีจนโควตาฟรี 500 build/เดือนหมด (Actions สั่ง deploy เฉพาะ `main`)
   - Account ID เขียนไว้ใน workflow แล้ว (`CLOUDFLARE_ACCOUNT_ID`) ไม่ใช่ความลับ ถ้าย้ายบัญชี Cloudflare ให้แก้ตรงนั้น
3. **ผูกโดเมน** — โปรเจกต์ → **Custom domains → Set up a custom domain** → `naraflood.com` (ใช้ www ด้วยก็เพิ่ม `www.naraflood.com` อีกตัว)
   - DNS ของ naraflood.com อยู่ที่ Cloudflare บัญชีเดียวกันแล้ว (สถานะ Active) → Cloudflare สร้าง record ให้เอง
     ถ้าฟ้องว่ามี record ซ้ำ ให้ไปที่ naraflood.com → **DNS → Records** ลบ A record เดิมของ GitHub (`185.199.108.153`–`185.199.111.153`) แล้วทำข้อนี้ใหม่
   - เสร็จแล้วรอ 5–30 นาที เปิด https://naraflood.com ถ้าเปิด DevTools → Network แล้ว header `server` เป็น `cloudflare` (ไม่ใช่ `GitHub.com`) แปลว่าย้ายสำเร็จ
4. **Supabase Auth** — Authentication → URL Configuration → Redirect URLs เพิ่ม `https://naraflood.com/**`
   Cloudflare ตัด `.html` ออกจาก URL หลังล็อกอินจึงกลับมาที่ `/route` ไม่ใช่ `/route.html` ถ้าในรายการมีแค่ชื่อเต็ม Supabase จะส่งไปที่ Site URL แทนหน้าที่กดล็อกอิน
5. **Supabase secrets** — ให้ลิงก์ในข้อความแจ้งเตือนชี้มาที่ naraflood.com
   ```bash
   supabase secrets set SITE_URL=https://naraflood.com
   supabase secrets set ADMIN_DASHBOARD_URL=https://naraflood.com/admin.html
   ```
6. **GitHub Pages** — เปิดทิ้งไว้ได้ ลิงก์เก่า `usmanwaji.github.io/waterchaidantai/...` จะยังส่งต่อมาที่ naraflood.com
   (GitHub จะเตือนว่า DNS ไม่ได้ชี้มาที่ GitHub — ไม่เป็นไร) จะปิดเมื่อไหร่ก็ได้ที่ repo → **Settings → Pages**
   ไฟล์ `CNAME` ใช้กับ GitHub Pages เท่านั้น Cloudflare ไม่อ่าน

**ข้อต่างจาก GitHub Pages ที่โค้ดรองรับไว้แล้ว**
- Cloudflare ส่ง `/map.html` ต่อไปที่ `/map` เสมอ (redirect 308) — ลิงก์ในโค้ดเขียน `.html` ตามเดิมได้ ใช้ได้ทั้งบน Cloudflare และ `node .devserver.mjs`
  - `js/tabbar.js` กับ `js/views.js` เติม `.html` กลับเอง (แถบล่างไฮไลต์ถูกหน้า · ตัวนับผู้เข้าชมนับต่อจากยอดเดิม)
  - `sw.js` เก็บสำเนาหน้าเว็บแบบไม่มีธง redirect ไว้ใช้ตอนออฟไลน์ (ถ้าเก็บแบบมีธง เบราว์เซอร์จะไม่ยอมเปิดหน้าตอนออฟไลน์)
  - โค้ดใหม่ที่อ่านชื่อหน้าจาก `location.pathname` ต้องรองรับทั้ง `/map` และ `/map.html`
- ต้องมี `404.html` เสมอ — ถ้าไม่มี Cloudflare จะส่งหน้าแรกกลับไปแทนทุก URL ที่ไม่มีอยู่จริง (สถานะ 200) ไฟล์ข้อมูลที่หายจะได้ HTML แทน error

### 1.1) Cloudflare Worker proxies (แก้ CORS ให้ API ราชการ)

หน้า map.html/index.html เรียก API บางตัวผ่าน Worker ฟรีของ Cloudflare เพราะต้นทางไม่เปิด CORS
ทุกตัว deploy แบบเดียวกัน: **dash.cloudflare.com → Workers & Pages → Create Worker → ตั้งชื่อตามตาราง → Edit code → วางไฟล์ → Save and deploy**
ถ้าตั้งชื่อ worker ตรงตามตาราง URL จะตรงกับที่ตั้งค่าไว้ในโค้ดแล้ว ไม่ต้องแก้อะไร

| ไฟล์ | ชื่อ worker | ใช้กับ | ทดสอบ |
|------|-------------|--------|--------|
| `ddpm-proxy.worker.js` | `ddpm-proxy` | map.html — ภาพกล้อง ปภ. | `https://ddpm-proxy.<บัญชี>.workers.dev/stations/PTN07` |
| `home-proxy.worker.js` | `home-proxy` | index.html — รวมข้อมูลหน้าแรกทุกแหล่งเป็นคำขอเดียว (ระดับน้ำ ฝน พยากรณ์ ทิศทางน้ำ เรดาร์) · ต้องผูก Service binding 4 ตัว + Cron Trigger (ด้านล่าง) | `https://home-proxy.<บัญชี>.workers.dev/` |
| `tmd-proxy.worker.js` | `tmd-proxy` | index.html — แผนที่ฝนคาดการณ์รายอำเภอ (ปิดการแสดงผลอยู่) · forecast.html — ฝนคาดการณ์รายอำเภอ + ปุ่มเปิดหน้าแผนที่เสี่ยงภัยรายอำเภอ | `https://tmd-proxy.<บัญชี>.workers.dev/region7days` · `/riskmap` · `/riskmap-district` · `/flashflood` |
| `hyd-proxy.worker.js` | `hyd-proxy` | map.html — ชั้น "โทรมาตร ชป.": สถานีอุทกวิทยา ชป. (hyd-app.rid.go.th/hydro8h.html) ที่ thaiwater ไม่มี เช่น X.199 · ต้องเปิด Smart Placement | `https://hyd-proxy.<บัญชี>.workers.dev/stations.json` |
| `ews-proxy.worker.js` | `ews-proxy` | map.html — ชั้น "◆ เตือนภัย ทน.": สถานีวัดระดับน้ำของระบบเตือนภัยล่วงหน้า กรมทรัพยากรน้ำ (ews1.dwr.go.th) ในนราธิวาส 7 สถานี เช่น STN2155 บ้านไอปาโจ · STN2233 ชุมชนยะกัง | `https://ews-proxy.<บัญชี>.workers.dev/stations.json` |
| `jps-proxy.worker.js` | `jps-proxy` | map.html — ชั้น "■ ฝั่งมาเลเซีย (ลุ่มโก-ลก)": ระดับน้ำ + ฝนสะสมวันนี้ ของ JPS มาเลเซีย (Public Infobanjir) เฉพาะลุ่มน้ำโก-ลกฝั่งรัฐกลันตัน เช่น Sg. Golok di Rantau Panjang · Kg. Jenob · Air Lanas · ไม่ต้องเปิด Smart Placement | `https://jps-proxy.<บัญชี>.workers.dev/stations.json` |
| `onwr-proxy.worker.js` | `onwr-proxy` | map.html — 4 ชั้นเรดาร์ สทนช. (เรดาร์ TMD + คาดการณ์ 3 ชม. · ฝนสะสม 3 ชม. ล่วงหน้ารายอำเภอ/ตำบล · ฝนสถานีรายชั่วโมง · สถานีเรดาร์) | `https://onwr-proxy.<บัญชี>.workers.dev/frames` |
| `naramet-proxy.worker.js` | `naramet-proxy` | index.html — การ์ด "ปริมาณฝนสะสม วันนี้ · เมื่อวาน": ส่งต่อเว็บ naramet.semet.uk (สถานีอุตุฯ นราธิวาส) ทั้งโดเมนพร้อมเปิด CORS | `https://naramet-proxy.<บัญชี>.workers.dev/rainfall` |
| `mekhfon-proxy.worker.js` | `mekhfon-proxy` | index.html — การ์ด "คาดการณ์ฝน" แท็บเรดาร์เมฆฝน: รายการภาพเมฆฝนเรดาร์รวมทุก 5 นาทีจาก app.mekhfon.com/tmd (ย้อนหลัง 30 นาที + คาดการณ์ 2 ชม.) · ตัวภาพหน้าเว็บดึงตรงจาก mekhfon | `https://mekhfon-proxy.<บัญชี>.workers.dev/frames` |
| `status-dash.worker.js` | `status-dash` | ไม่ได้ใช้กับหน้าเว็บ — หน้าสถานะ Worker ทุกตัวสำหรับผู้ดูแล เปิดได้เฉพาะลิงก์ที่มีรหัสลับ · ต้องผูก Service binding 7 ตัว + secret `DASH_KEY` (ด้านล่าง) | `https://status-dash.<บัญชี>.workers.dev/<DASH_KEY>` |

`home-proxy` เก็บผลของแต่ละแหล่งไว้ใน Cache ของ Cloudflare แล้วตอบหน้าแรกเป็น JSON ก้อนเดียว
ยกเว้นระดับน้ำ thaiwater (ตอบ 429 ให้ IP ร่วมของ Cloudflare) และพยากรณ์ open-meteo (ตอบ Worker ไม่ทัน) ที่หน้าเว็บดึงตรง
Cron ทุกนาทีดึงข้อมูลไว้ล่วงหน้า แต่ละส่วนดึงเฉพาะเมื่อถึงรอบของมัน (นาทีที่ไม่มีอะไรถึงรอบไม่ยิงต้นทาง) คนดูจึงเจอแคชที่สดเสมอ:

| ข้อมูล | รอบที่ Worker ดึงใหม่ |
|---|---|
| ระดับน้ำ ปภ. | ทุก 5 นาที |
| โทรมาตร ชป. | ทุก 2 นาทีจนกว่าจะได้ค่ารอบ 15 นาทีใหม่ (:00/:15/:30/:45) · ได้แล้วรอรอบถัดไป · ต้นทางค้างเกิน 30 นาทีใช้ทุก 10 นาที |
| ทิศทางน้ำ ชป. | ทุกครั้งที่ได้ค่าโทรมาตรรอบใหม่ |
| เรดาร์ฝนระยะสั้น | ทุก 14 นาที |
| ทิศทางน้ำ ปภ. (กราฟรายชั่วโมง) | ชั่วโมงละครั้ง |
| X.199 (hyd-app รายชั่วโมง) | ทุก 5 นาทีจนกว่าจะได้ค่าของชั่วโมงใหม่ · ได้แล้วทุก 30 นาที · ต้นทางค้างเกิน 2 ชม.ใช้ทุก 30 นาที |
| ฝนคาดการณ์รายอำเภอ | ทุก 12 ชม. |
| ฝนสะสม 3 วัน | ทุก 22 ชม. |
| พยากรณ์รายภาค กรมอุตุฯ | วันละครั้ง 14:00 น. |
| เกณฑ์เฝ้าระวัง ปภ. | ทุกวันที่ 15 ของเดือน |

ดึงไม่สำเร็จพัก 3 นาที · เจอ 429 พัก 5 → 10 → 20 … นาที (สูงสุด 1 ชม.) · แท็บหน้าแรกที่เปิดค้างขอส่วนที่อัปเดตถี่ (ปภ. ชป. hyd ทิศทางน้ำ nowcast) จาก home-proxy ทุก 2 นาทีในคำขอเดียว · หน้าแผนที่ขอส่วน ปภ. ตามรอบดึงของ Worker (ราว 5 นาที) · ทั้งหมดตอบจากแคช
ใช้แผนฟรีได้ทั้งหมด (ไม่ใช้ KV) · หลัง deploy ต้องตั้ง:
- **Settings → Bindings → Add binding → Service binding** 4 ตัว ชื่อตัวแปรต้องตรง:
  `TELERID` → `telerid-proxy` · `HYD` → `hyd-proxy` · `TMD` → `tmd-proxy` · `SELF` → `home-proxy` (ตัวเอง ใช้กับ cron)
  (Worker เรียก Worker อื่นในบัญชีเดียวกันผ่าน URL workers.dev ไม่ได้ ได้ error 1042)
- **Settings → Trigger events → Cron Triggers**: `* * * * *` (ทุกนาที)
  Placement มีผลกับ fetch เท่านั้น cron จึงเรียก `/cron` ของตัวเองผ่าน `SELF` ให้ไปรันที่ BKK ใช้แคชชุดเดียวกับคนดู
- **Settings → Runtime → Placement → Region**: AWS `ap-southeast-7` (ให้ทุกคำขอใช้แคชที่ BKK ชุดเดียว)
- ตั้ง cron ของ home-proxy แล้ว ปิด Cron Trigger ของ `telerid-proxy` ได้ (home-proxy เรียก `/stations.json` เองตามรอบโทรมาตรแทน)

ตรวจ: เปิด `/home.json` สักครั้ง แล้วเปิด `/` ทุกส่วนควรมี `ageSec` และ `lastError` เป็น null · `hint` บอกว่ายังขาด binding ตัวไหน
หลังตั้ง cron สักพัก ช่อง `cron` ต้องมี `lastRunAgoSec` ไม่เกินราว 300 (รอบ ปภ.) และ `runsIn` เป็น `BKK`
ถ้ายังไม่ deploy หรือส่วนไหนล่ม หน้าแรกดึงส่วนนั้นตรงจากต้นทางแบบเดิมเอง ไม่พัง

`status-dash` รวมหน้าสถานะ (`/`) ของ home-proxy, telerid-proxy, hyd-proxy, ews-proxy, tmd-proxy, ddpm-proxy, onwr-proxy และรุ่น service worker ของเว็บจริงไว้หน้าเดียว (รีเฟรชเองทุก 2 นาที เก็บผล 60 วิ)
ไม่มีลิงก์จากเว็บ เปิดได้เฉพาะ `/<DASH_KEY>` path อื่นตอบ 404 · หลัง deploy ต้องตั้ง:
- **Settings → Bindings → Service binding** 7 ตัว: `HOME` → `home-proxy` · `TELERID` → `telerid-proxy` · `HYD` → `hyd-proxy` · `EWS` → `ews-proxy` · `TMD` → `tmd-proxy` · `DDPM` → `ddpm-proxy` · `ONWR` → `onwr-proxy`
- **Settings → Variables and Secrets → Secret** ชื่อ `DASH_KEY` ค่าเป็นข้อความสุ่มยาว ๆ (ห้าม commit ลง repo นี้ เพราะ repo เป็นสาธารณะ) · เปลี่ยนค่า = ลิงก์เดิมใช้ไม่ได้ทันที
- **Settings → Runtime → Placement → Region**: AWS `ap-southeast-7` (ให้เห็นแคชของ home-proxy ชุดเดียวกับที่ cron เขียน)

`ews-proxy` ดึงรายชื่อสถานีทั้งประเทศจาก ews1.dwr.go.th (~3 MB) แล้วส่งเฉพาะสถานีวัดระดับน้ำในนราธิวาส (~2 KB) แคช 10 นาที
ews.dwr.go.th ตัดการเชื่อมต่อจาก IP นอกไทย แต่ ews1 เปิดได้จากทุกที่ จึงไม่ต้องเปิด Smart Placement · หน้าแรกของ worker บอกว่าเปิดได้ทางไหน
ถ้ายังไม่ deploy รอบที่มี `/stations.json` หน้า map จะขึ้น "บางแหล่งข้อมูลโหลดไม่สำเร็จ" เฉพาะชั้นนี้ ชั้นอื่นทำงานปกติ

`onwr-proxy` กรองข้อมูลให้เหลือเฉพาะนราธิวาสก่อนส่ง (ต้นทาง `zones?level=subdistrict` ใหญ่ 8 MB) และแคชผล 5 นาที
ถ้ายังไม่ deploy หน้า map จะขึ้น "โหลดข้อมูล สทนช. ไม่สำเร็จ" เฉพาะชั้นเหล่านี้ ชั้นอื่นทำงานปกติ

`naramet-proxy` มีไว้เพราะ naramet ย้ายจาก naramet.pages.dev มา naramet.semet.uk ซึ่งไม่เปิด CORS ไม่ยอมให้ฝังในกรอบ และเป็นแอป React/Vite
หน้าแรกฝัง `https://naramet-proxy.<บัญชี>.workers.dev/rainfall` เป็น iframe · worker ส่งต่อทั้งโดเมน (แคช 2 นาที) ตัดหัวห้ามฝังกรอบ
และแทรกสคริปต์ต้นหน้าที่บอกหน้าแรกว่าแอปขึ้นแล้ว ซ่อนเมนูบนสุด และเลือกแท็บ "นราธิวาส"
ถ้ายังไม่ deploy การ์ดจะขึ้น "โหลดแผนที่ปริมาณฝนสะสมในหน้านี้ไม่ขึ้น" พร้อมลิงก์เปิดหน้าเต็ม ส่วนอื่นของหน้าแรกทำงานปกติ

`tmd-proxy` เส้นทาง `/riskmap` ดึงฝนสะสมรายวันคาดการณ์รายอำเภอจาก hpc.tmd.go.th (ไฟล์ทั้งประเทศ ~570 KB)
กรองเหลือ 13 อำเภอนราธิวาสแล้วแคช 1 ชม. → เหลือ ~2 KB · ถ้ายังไม่ deploy รอบใหม่
หน้า forecast.html จะขึ้น "โหลดไม่สำเร็จ" เฉพาะการ์ดฝนรายอำเภอ ส่วนอื่นทำงานปกติ · หน้า index.html
ใช้เส้นทางเดียวกันวาดเป็นแผนที่ 13 อำเภอพร้อมตัวเลขฝนรายวัน (การ์ด "คาดการณ์ปริมาณฝนรายอำเภอ")
ถ้ายังไม่ deploy การ์ดนี้จะขึ้น "โหลดไม่สำเร็จ" เช่นกัน ส่วนอื่นของหน้าแรกทำงานปกติ

`tmd-proxy` เส้นทาง `/flashflood` ส่งต่อจุดเสี่ยงน้ำท่วมฉับพลัน 24 ชม. ของ สสน. (ต้นทางไม่เปิด CORS) ให้แถบเตือนใน map.html
ถ้ายังไม่ deploy รอบใหม่ หน้าแผนที่ใช้รายงานตำบลเสี่ยง (CSV) ของ สสน. แทน ซึ่งไม่มีพิกัดและไฟล์ต้นทางขาดเป็นบางช่วง

`tmd-proxy` เส้นทาง `/riskmap-district` เสิร์ฟหน้าเว็บ "แผนที่เสี่ยงภัยรายอำเภอ" ของ hpc.tmd.go.th
ให้ปุ่ม **คาดการณ์ปริมาณฝนรายอำเภอ** ใน forecast.html ฝังเป็น iframe โดยล็อกตัวกรองไว้ที่นราธิวาส
(ต้นทางเลือกจังหวัดจาก URL ไม่ได้ และช่องค้นหาของต้นทางไม่วาดตารางใหม่ให้เอง ต้องพิมพ์จังหวัดก่อนแล้วเปลี่ยนวันซ้ำ — worker แทรกช่องที่หายไปกลับให้)
เส้นทาง `/static/...` กับ `/api/...` ของ worker เป็นตัวส่งต่อไฟล์ที่หน้านั้นเรียก ห้ามลบ
ถ้ายังไม่ deploy รอบใหม่ กดปุ่มแล้วกรอบจะขึ้นข้อความ `Unknown route` — ใช้ลิงก์ "เปิดหน้าเต็มที่เว็บกรมอุตุฯ" ในหัวกรอบแทนได้

---

## 2) ฐานข้อมูล (Supabase)

รัน SQL ตามลำดับใน **Supabase Dashboard → SQL Editor → New query → paste → Run**
(ต้องรัน `schema.sql` และ v2–v5 มาก่อนแล้วตามการตั้งค่าเดิม)

| ไฟล์ | สร้างอะไร |
|------|-----------|
| `supabase/schema-v6.sql` | `shelters`, `incidents`, `resource_requests`, `alert_rules`, `alert_log` + คอลัมน์ `profiles.province_scope` + ฟังก์ชัน `can_edit_province()` |
| `supabase/schema-v7.sql` | `audit_log` (บันทึกการกระทำแอดมิน) |
| `supabase/schema-v8.sql` | `vulnerable_people` (กลุ่มเปราะบาง, RLS เข้มงวด PDPA) + ฟังก์ชัน `is_admin_for_province()` |
| `supabase/schema-v9.sql` | `page_views` + ฟังก์ชัน `bump_page_view()` / `get_page_views()` — ตัวนับผู้เข้าชมมุมขวาล่างของทุกหน้า |
| `supabase/schema-v14.sql` | `popups` + Storage bucket `popups` + ฟังก์ชัน `popup_*` — ป๊อปอัพประกาศ (ข้อ 2.3) |

หน้าเว็บที่พึ่งตารางเหล่านี้ (shelter, eoc, alert, resources, admin, people) จะ **degrade gracefully** ถ้ายังไม่ได้รัน — ไม่ error แค่ไม่มีข้อมูลสด
ป้ายนับผู้เข้าชมก็เช่นกัน — ถ้ายังไม่ได้รัน `schema-v9.sql` ป้ายจะไม่ขึ้น (ไม่มี error)

**ดูสถิติผู้เข้าชมย้อนหลัง** ที่ SQL Editor:
```sql
select day, sum(views) as views from public.page_views group by day order by day desc limit 30;
select path, sum(views) as views from public.page_views group by path order by views desc;
```

**สิทธิ์ (RLS) โดยย่อ**
- `shelters` — อ่านสาธารณะ · แก้/เพิ่มเฉพาะสมาชิกอนุมัติในจังหวัดที่รับผิดชอบ
- `incidents` / `resource_requests` — อ่าน/เขียนเฉพาะสมาชิกอนุมัติ
- `alert_rules` / `alert_log` — เฉพาะสมาชิกอนุมัติ (มี chat/channel id)
- `audit_log` — อ่านเฉพาะแอดมิน
- `vulnerable_people` — เห็น/แก้ได้เฉพาะ **แอดมินของจังหวัดนั้น** เท่านั้น (ข้อมูลอ่อนไหว)

ตั้งขอบเขตจังหวัดให้สมาชิก/แอดมินได้ที่หน้า **admin.html** (ช่อง “ขอบเขตจังหวัด”)

### 2.1) หน้าอัปโหลดแบบสำรวจสำหรับเจ้าหน้าที่ (`staff-upload.html`, schema v11)

เจ้าหน้าที่อัปโหลด Excel/PDF แบบสำรวจ **บ้านพี่เลี้ยง** หรือ **ที่จอดรถหนีน้ำ** แล้วหน้า shelter.html ใช้ชุดใหม่ทันที
หน้านี้ไม่มีลิงก์จากหน้าไหนในเว็บ และไม่ให้ search engine เก็บ · สิทธิ์อัปโหลดอยู่ที่ **คีย์ลับในลิงก์** (ตรวจที่ฐานข้อมูล ไม่ใช่แค่ซ่อน URL)

1. รัน `supabase/schema-v11.sql` ใน SQL Editor (ครั้งเดียว)
2. ออกคีย์ให้แต่ละคน (คีย์ = ข้อความสุ่มยาว ๆ ที่ตั้งเอง ฐานข้อมูลเก็บแค่ค่า hash):
   ```sql
   insert into public.survey_upload_keys(label, key_hash)
   values ('ชื่อคน/หน่วยงาน', encode(sha256(convert_to('คีย์ลับ', 'UTF8')), 'hex'));
   ```
3. ส่งลิงก์ `https://naraflood.com/staff-upload.html#k=คีย์ลับ` ให้คนนั้น (เปิดครั้งแรกแล้วเครื่องจะจำคีย์ไว้ และลบคีย์ออกจากแถบที่อยู่)
4. ปิดสิทธิ์: `update public.survey_upload_keys set active = false where label = 'ชื่อคน/หน่วยงาน';`

ทุกการอัปโหลดเก็บประวัติพร้อมชื่อผู้อัปโหลด ย้อนกลับเวอร์ชันเก่า หรือกลับไปใช้ไฟล์ที่ติดมากับเว็บ (`js/hosts_nwt.js`, `js/parking_nwt.js`) ได้จากหน้าเดียวกัน

### 2.2) หน้าอัปโหลดความเสี่ยงน้ำป่าไหลหลากและดินโคลนถล่ม (`admin-upload.html`, schema v12)

เจ้าหน้าที่อัปโหลด Excel/PDF **ตารางคาดการณ์หมู่บ้านเสี่ยงภัยน้ำหลากดินถล่ม 36 ชม.** (กรมทรัพยากรน้ำ) แล้วปุ่ม **ความเสี่ยงน้ำป่าไหลหลากและดินโคลนถล่ม** ในหน้า forecast.html ใช้ชุดใหม่ทันที
หน้านี้ไม่มีลิงก์จากหน้าไหนในเว็บ และไม่ให้ search engine เก็บ · เข้าใช้ด้วย **รหัสผ่านชุดเดียว** ที่ตรวจที่ฐานข้อมูล (รหัสผ่านไม่อยู่ในโค้ดหน้าเว็บหรือ repo)

1. รัน `supabase/schema-v12.sql` ใน SQL Editor (ครั้งเดียว) **ก่อน** merge ขึ้น `main`
2. ตั้งรหัสผ่านใน SQL Editor (ฐานข้อมูลเก็บแค่ค่า bcrypt · **อย่าใส่รหัสจริงลงไฟล์ใน repo** เพราะ repo เป็นสาธารณะ):
   ```sql
   select public.ffr_set_password('รหัสผ่าน');
   ```
   เปลี่ยนรหัสด้วยคำสั่งเดิม — เครื่องที่ล็อกอินค้างไว้จะต้องใส่รหัสใหม่
3. เจ้าหน้าที่เปิด `https://naraflood.com/admin-upload.html` → ใส่รหัสผ่าน → เลือกไฟล์ → ตรวจตัวอย่าง (ช่วงเวลา แผนที่ รายชื่อ) → **เผยแพร่ขึ้นเว็บ**

- ตารางต้องมีหัวคอลัมน์ อำเภอ · ตำบล · หมู่บ้าน · ค่า FFR และระดับความเสี่ยง (ไม่มีคอลัมน์ระดับ ระบบใช้ค่า FFR ≥ 0.4 = เสี่ยงสูง · ≥ 0.2 = ปานกลาง และเตือนให้ตรวจ) · มีคอลัมน์จังหวัดจะเก็บเฉพาะนราธิวาส
- ช่วงเวลาคาดการณ์อ่านจากบรรทัดหัวไฟล์ (เช่น "วันที่ 4 พฤศจิกายน 2569 เวลา 12.00น. ถึง 6 พฤศจิกายน 2569 เวลา 00.00น.") แล้วเขียนเป็น "4 พ.ย. 2569 12.00 น. – 6 พ.ย. 2569 00.00 น." ให้ตรวจ/แก้ก่อนเผยแพร่ — ขึ้นที่บรรทัด "ช่วงเวลา" ของหน้า forecast
- ล็อกอินค้างได้ 12 ชม. ต่อแท็บ · รหัสผิด 10 ครั้งใน 15 นาที (หรือ 60 ครั้งรวมทุกเครื่อง) ระบบปิดล็อกอินชั่วคราว
  ถ้าเจ้าหน้าที่ถูกล็อกเพราะมีคนเดารหัส: `delete from public.ffr_login_fail;`
- ทุกการอัปโหลดเก็บประวัติ ย้อนกลับเวอร์ชันเก่า หรือกลับไปใช้ไฟล์ที่ติดมากับเว็บ (`js/ffr_risk_data.js`) ได้จากหน้าเดียวกัน
- ยังไม่ได้รัน v12 / ยังไม่เคยอัปโหลด / ฐานข้อมูลล่ม: forecast.html ใช้ `js/ffr_risk_data.js` ตามเดิม
- รอบที่ไฟล์ไม่มีหมู่บ้านของนราธิวาสเลย (มีแต่จังหวัดอื่น): เผยแพร่ชุดว่างได้ หน้า forecast จะแสดงว่า "ไม่มีหมู่บ้านเสี่ยง" ในช่วงเวลานั้น — ต้องรัน `supabase/schema-v13.sql` ใน SQL Editor ก่อน (ครั้งเดียว)

### 2.3) ป๊อปอัพประกาศหน้าเว็บ (`admin-upload.html#popup`, schema v14)

เจ้าหน้าที่อัปโหลดรูปประกาศ (หลายรูปได้ ผู้ชมปัดซ้ายดูต่อ) ตั้ง **วันเวลาเริ่ม–หยุดแสดง** และ **จำนวนครั้งต่อวันต่อคน** แล้วป๊อปอัพขึ้นทุกหน้าของเว็บ (`js/announce.js`)
ใช้ **รหัสผ่านชุดเดียวกับข้อ 2.2** (ต้องรัน v12 และตั้งรหัสไว้ก่อน)

1. รัน `supabase/schema-v14.sql` ใน SQL Editor (ครั้งเดียว · รันซ้ำได้) — สร้างตาราง `popups`, Storage bucket `popups` (อ่านได้ทุกคน · รูปละไม่เกิน 5 MB) และฟังก์ชัน `popup_*`
2. เจ้าหน้าที่เปิด `https://naraflood.com/admin-upload.html#popup` → ใส่รหัสผ่าน → แท็บ **ป๊อปอัพประกาศ** → ใส่หัวข้อ เลือกรูป ตั้งเวลา/จำนวนครั้ง → **ดูตัวอย่าง** → **เผยแพร่**
3. รายการด้านล่างของแท็บ: ดู · แก้ไข (หัวข้อ เวลา จำนวนครั้ง) · ปิด/เปิดชั่วคราว · ลบ (ลบรูปใน Storage ด้วย) — จะเปลี่ยนรูปให้ลบแล้วสร้างใหม่

- รูปถูกย่อในเบราว์เซอร์ก่อนอัปโหลด (ด้านยาวไม่เกิน 1800 px เป็น WebP) ชื่อไฟล์สุ่ม แคชในเบราว์เซอร์ผู้ชม 1 ปี
- การนับครั้งอยู่ในเครื่องผู้ชม (นับวันตามเวลาไทย · เปลี่ยนหน้าในแท็บเดิมไม่นับซ้ำ) มีหลายป๊อปอัพพร้อมกันจะรวมรูปไว้ในกล่องเดียว
- สิทธิ์อัปโหลด/ลบรูป: Storage ยอมเฉพาะชื่อไฟล์ที่ `popup_upload_paths()` / `popup_delete()` ออกตั๋วให้หลังตรวจรหัสแล้ว (อายุ 15 นาที) คนที่มีแค่ anon key ในโค้ดหน้าเว็บเขียนหรือลบไฟล์ไม่ได้
- ยังไม่ได้รัน v14 / ฐานข้อมูลล่ม / ออฟไลน์: หน้าเว็บไม่แสดงป๊อปอัพ ไม่มี error · แท็บในหน้า admin ขึ้นว่ายังไม่ได้ติดตั้ง
- ดูทั้งหมดใน SQL Editor: `select id, title, start_at, end_at, per_day, active from public.popups order by id desc;`

### 2.4) หน้าสื่อเรียนรู้ (`learn.html`) และแท็บ "สื่อเรียนรู้" ใน `admin-upload.html` (schema v15 + Edge Function `learn-upload`)

`learn.html` เปิดใช้ได้ทันทีหลัง deploy ไม่ต้องตั้งอะไร: บทเรียนและแบบทดสอบอยู่ใน `js/learn-lessons.js` สื่อจากห้องสมุด ปภ. อยู่ใน `data/learn-ddpm.json`
ส่วนที่ต้องตั้งครั้งเดียวคือการให้เจ้าหน้าที่อัปโหลดสื่อเพิ่มเอง (ใช้รหัสผ่านเดียวกับข้อ 2.2):

1. รัน `supabase/schema-v15.sql` ใน SQL Editor (ต้องรัน v12 มาก่อน) — สร้างตาราง `learn_media` และ Storage bucket `learn-media` (สาธารณะ ไฟล์ละไม่เกิน 50 MB)
2. deploy ฟังก์ชันที่ตรวจรหัสแล้วออกลิงก์อัปโหลด/ลบไฟล์:
   ```bash
   supabase functions deploy learn-upload --remote=tnvzeahfugmmrydtnsdv   # รันจากโฟลเดอร์ราก repo
   ```
   Supabase CLI v3 ต้องมี `supabase/config.toml` (มีใน repo แล้ว ตั้ง `verify_jwt = false` ให้ learn-upload ไว้) และใช้ `--remote=<ref>` แทนการ link
3. รัน `supabase/schema-v16.sql` (ติดดาว "เนื้อหาสำคัญ" และแก้ไขสื่อ) — เพิ่มคอลัมน์ `starred` ฟังก์ชัน `learn_media_set_star` และ `learn_media_update` · ไม่ต้อง deploy ฟังก์ชันใหม่
4. เจ้าหน้าที่เปิด `https://naraflood.com/admin-upload` → ใส่รหัสผ่าน → แท็บ **สื่อเรียนรู้** → เลือกไฟล์หรือวางลิงก์ YouTube → เลือกผู้ชมและบทเรียน → **เผยแพร่**

- ผูกบทเรียน: ภาพแสดงในเนื้อหาบทนั้น ไฟล์/วิดีโอ/ลิงก์ขึ้นในกล่อง "ดูต่อ" ท้ายบท · ไม่ผูก: ขึ้นในคลังสื่อหมวด "จาก ปภ.นราธิวาส"
- ติดดาว (ช่อง ★ ตอนอัปโหลด หรือปุ่ม ★ ในรายการที่เผยแพร่แล้ว): สื่อขึ้นในกล่อง "★ เนื้อหาสำคัญ" บนสุดของ learn.html ขึ้นก่อนสื่ออื่นในคลังสื่อและท้ายบท และมีป้าย "★ สำคัญ" · ยังไม่รัน v16: ปุ่มดาวในรายการไม่แสดง และการติดดาวตอนอัปโหลดจะไม่ถูกบันทึก
- จัดการสื่อที่เผยแพร่แล้ว (ตาราง "สื่อที่เผยแพร่แล้ว"): ค้นหาจากชื่อ ที่มา หรือบทเรียน · **แก้ไข** โหลดสื่อขึ้นฟอร์มเดิมให้เปลี่ยนชื่อ คำอธิบาย ที่มา ผู้ชม บทเรียน ดาว หรือเปลี่ยนไฟล์/ลิงก์ (เปลี่ยนไฟล์แล้วไฟล์เดิมถูกลบจาก bucket) · **ลบ** ลบทั้งรายการและไฟล์ · ยังไม่รัน v16: กดบันทึกการแก้ไขแล้วหน้าจอบอกให้รัน v16
- ภาพจากมือถือที่ใหญ่กว่า 1.5 MB ถูกย่อเป็น WebP ด้านยาว 2400 px ในเครื่องก่อนอัปโหลด
- ยังไม่ได้รัน v15 หรือยังไม่ได้ deploy ฟังก์ชัน: learn.html ใช้งานได้ตามปกติ (แค่ไม่มีสื่อที่อัปโหลด) และแท็บสื่อเรียนรู้บอกว่ายังไม่ได้ติดตั้ง

**ดึงสื่อจากห้องสมุด ปภ. ใหม่** (เมนู ความรู้ภัยพิบัติ ทั้ง 5 เมนูย่อย ของ elibrary.disaster.go.th) — รันในเครื่องแล้ว commit:
```bash
cd learn-sync && npm install && cd ..   # ครั้งแรกครั้งเดียว (ติดตั้ง sharp ไว้ย่อภาพปก)
node learn-sync/sync.mjs
git add data/learn-ddpm.json learn/ddpm && git commit -m "learn: ดึงสื่อห้องสมุด ปภ. รอบใหม่"
```
ไฟล์แนบที่เล็กกว่า 5 MB เก็บไว้ใน `learn/ddpm/files/` บน naraflood.com · ใหญ่กว่านั้นลิงก์ไปเซิร์ฟเวอร์ของ ปภ. ตรง · วิดีโอเล่นจาก YouTube ของเจ้าของผลงาน
ปรับผู้ชมรายชิ้นหรือตัดสื่อที่ไม่เกี่ยวข้องได้ที่ตาราง `AUD` และ `SKIP` ใน `learn-sync/sync.mjs`

---

## 3) แจ้งเตือนน้ำผ่าน Telegram (Edge Functions `telegram-webhook` + `notify-water`)

> ใช้ **Telegram Bot API** เพราะส่งข้อความได้ไม่จำกัดและไม่มีค่าใช้จ่าย
> ต่างจาก LINE OA ที่จำกัดโควตาข้อความต่อเดือน (LINE Notify เองก็ปิดบริการไปแล้ว มี.ค. 2025)

### 3.1 เตรียมบอท Telegram
1. เปิด Telegram แล้วทักหา **@BotFather** → ส่ง `/newbot` → ตั้งชื่อและ username (ต้องลงท้ายด้วย `bot`)
2. BotFather จะให้ **token** หน้าตาแบบ `123456789:AAH...` — เก็บไว้ใช้ข้อ 3.2 และ 3.3
3. เอา username ของบอทไปใส่ค่า `TG_BOT` ในไฟล์ `alert.html` (ไม่ต้องใส่ `@`)
   เพื่อให้ปุ่ม "เปิดบอทใน Telegram" ในหน้าแจ้งเตือนชี้ถูกตัว

> หมายเหตุ: บอทส่งข้อความได้เฉพาะคนที่ **กด `/start` แล้ว** หรือ **กลุ่มที่บอทอยู่** เท่านั้น
> (ส่งหาคนที่ไม่เคยทักบอทไม่ได้ — กันสแปมเหมือนกับฝั่ง LINE)

### 3.2 Deploy webhook ให้ประชาชนสมัครเองได้ (Edge Function `telegram-webhook`)

ฟังก์ชันนี้ทำให้กด `/start` ในบอทแล้วเลือกระดับได้เลย **ไม่ต้องให้เจ้าหน้าที่เปิด
`getUpdates` อ่าน chat id ให้ทีละคน** — สมัครที่จับคู่ได้คือระดับ "ทั้งจังหวัดนราธิวาส"
เท่านั้น (ตั้งใจไม่ทำเลือกรายอำเภอ เพราะเครื่องยนต์แจ้งเตือนใน `notify-water` จับคู่กฎ
ด้วยจังหวัดหรือรหัสสถานีที่แน่นอนเท่านั้น ไม่เคยอ่านชื่ออำเภอจากสถานี — ทำปุ่มเลือก
อำเภอไปจะได้กฎที่ดูถูกต้องแต่กรองไม่ได้จริง) ใครอยากได้แจ้งเตือนเฉพาะสถานีเดียว
ให้พิมพ์ `/status` ในบอทเพื่อดู chat id แล้วแจ้งเจ้าหน้าที่ตั้งกฎเองในข้อ 3.5

```bash
supabase functions deploy telegram-webhook --no-verify-jwt

supabase secrets set TELEGRAM_BOT_TOKEN=<token จาก BotFather ข้อ 3.1>
supabase secrets set TELEGRAM_WEBHOOK_SECRET=<สุ่มสตริงยาว ๆ เอง ไม่ใช่ตัวเดียวกับ CRON_SECRET>
```

แล้วผูก webhook เข้ากับบอท (ทำครั้งเดียว):
```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d url="https://tnvzeahfugmmrydtnsdv.supabase.co/functions/v1/telegram-webhook" \
  -d secret_token="<TELEGRAM_WEBHOOK_SECRET เดียวกับด้านบน>"
```
ต้องได้ `{"ok":true,"result":true,...}` กลับมา · ตรวจสอบทีหลังได้ด้วย
`https://api.telegram.org/bot<TOKEN>/getWebhookInfo`

- `secret_token` คือด่านกันคนอื่นยิง POST ปลอมมาที่ endpoint นี้ (Telegram จะแนบ
  header `X-Telegram-Bot-Api-Secret-Token` มาให้ทุกครั้ง ฟังก์ชันเทียบค่าเอง)
- `--no-verify-jwt` จำเป็นเหมือนกับ `notify-water` เพราะ Telegram ไม่ส่ง JWT ของ Supabase มา

### 3.3 Deploy function ยิงแจ้งเตือน (Edge Function `notify-water`) + secrets
```bash
supabase login
supabase link --project-ref tnvzeahfugmmrydtnsdv

supabase functions deploy notify-water --no-verify-jwt

supabase secrets set TELEGRAM_BOT_TOKEN=<token เดียวกับข้อ 3.1/3.2>
supabase secrets set CRON_SECRET=<สุ่มสตริงยาว ๆ เอง>
supabase secrets set SITE_URL=https://naraflood.com
```
- `--no-verify-jwt` จำเป็น เพราะฟังก์ชันถูกเรียกโดยตัวตั้งเวลา ไม่ใช่ผู้ใช้ล็อกอิน (ป้องกันด้วย `CRON_SECRET` แทน)
- **ไม่ต้อง** ตั้ง `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` — Supabase ใส่ให้อัตโนมัติ

### 3.4 ตั้งเวลาให้รันทุก 15 นาที (Supabase SQL Editor)
```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'notify-water-15min',
  '*/15 * * * *',
  $$
  select net.http_post(
    url     := 'https://tnvzeahfugmmrydtnsdv.supabase.co/functions/v1/notify-water',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET เดียวกับ 3.3>'),
    body    := '{}'::jsonb
  );
  $$
);
```
(หรือใช้ Dashboard → Edge Functions → notify-water → Schedules แต่ต้องใส่ header `x-cron-secret` เอง)

### 3.5 เพิ่มกฎเฉพาะทาง (ถ้าต้องการ) + ทดสอบ
ถ้าทำข้อ 3.2 แล้ว ประชาชนทั่วไปสมัครรับแจ้งเตือนทั้งจังหวัดเองได้จากปุ่มในบอทอยู่แล้ว
ไม่ต้องเพิ่มกฎในนี้ · เข้าหน้านี้เฉพาะตอนต้องการกฎที่ระบบไม่รองรับเอง เช่น
**เฉพาะสถานีเดียว** หรือ **กลุ่ม/หน่วยงานที่อยากตั้งเกณฑ์เอง**

- เพิ่มกฎที่หน้า **alert.html** (ล็อกอินสมาชิกอนุมัติ → ⚙️ กติกาแจ้งเตือน → + เพิ่มกฎ)
  เช่น metric `% ของตลิ่ง`, threshold `80`, channel `telegram:-1001234567890`
  (chat id ของผู้ใช้แต่ละคนดูได้จากพิมพ์ `/status` ในบอท ไม่ต้องเปิด `getUpdates` เอง)
- ทดสอบยิงเองครั้งเดียว:
```bash
curl -X POST 'https://tnvzeahfugmmrydtnsdv.supabase.co/functions/v1/notify-water' \
  -H 'x-cron-secret: <CRON_SECRET>'
```
คืนค่า `{"ok":true,"checked":N,"fired":M}` · ข้อความจริงจะเข้า Telegram และถูกบันทึกใน `alert_log`
(ถ้า `fired` ขึ้นแต่ข้อความไม่เข้า ให้ดู log ของฟังก์ชันใน Supabase — จะมีเหตุผลจาก Telegram เช่น chat id ผิด หรือผู้ใช้บล็อกบอท)

> `cooldown_min` (ค่าเริ่มต้น 180 นาที) กันสแปม — ตอนทดสอบถ้าอยากให้ยิงซ้ำทันที ให้ลบแถวล่าสุดใน `alert_log` ของกฎนั้น

---

## 4) LINE OA ถามสถานการณ์แล้วตอบทันที (Edge Function `line-webhook`)

> LINE OA แผนฟรีใช้เป็น **ประตูหน้า**: ชาวบ้านแตะเมนูหรือพิมพ์ถาม แล้วบอทตอบด้วย Reply ซึ่งไม่นับโควตา
> ข้อความที่เราส่งก่อน (push/broadcast) นับโควตา **300 ข้อความ/เดือน** ตามจำนวนผู้รับ จึงไม่ใช้เตือนประชาชนทั่วไป
> การเตือนอัตโนมัติถึงทุกคนยังเป็นของ Telegram (ข้อ 3) ตามเดิม · แบบเต็มอยู่ใน `LINE-OA-PLAN.md`
>
> ตัวเลขโควตาและเพดาน Reply ปี 2570 ยังไม่ได้ยืนยันกับหน้าเว็บ LINE โดยตรง ตรวจที่
> developers.line.biz/en/docs/messaging-api/pricing/ และหน้าแพ็กเกจ LINE for Business ประเทศไทยก่อนเปิดใช้

### 4.1 สร้างบัญชีและ channel (ทำครั้งเดียวในคอนโซล LINE)
1. `manager.line.biz` → **Create account** · ชื่อ "NaraFlood เตือนน้ำนราธิวาส" · ประเภท หน่วยงานรัฐ/สาธารณประโยชน์ · แผน **Free (Communication)**
2. Settings → **Messaging API** → **Enable Messaging API** → สร้าง Provider ใหม่ (เช่น `naraflood`)
3. Settings → **Response settings**
   - Chat: **ปิด** (ให้ webhook ตอบทั้งหมด · อยากให้เจ้าหน้าที่ตอบแชทเองภายหลังค่อยเปิดโหมดผสม)
   - Greeting message: **ปิด** (webhook ส่งข้อความต้อนรับเอง ไม่งั้นผู้ใช้ได้ 2 ข้อความซ้อน)
   - Auto-response: **ปิด** · Webhooks: **เปิด**
4. Settings → Account settings → "อนุญาตให้เชิญเข้ากลุ่ม": **ปิด** (บอทเฟสนี้ตอบเฉพาะแชทส่วนตัว)
5. `developers.line.biz/console` → channel ที่เพิ่งสร้าง
   - แท็บ **Basic settings** → คัดลอก **Channel secret**
   - แท็บ **Messaging API** → ออก **Channel access token (long-lived)** · จด **Basic ID** (`@xxxxxxx`)

> **ห้ามใส่ Channel secret หรือ access token ลงไฟล์ใด ๆ ใน repo** (repo เป็นสาธารณะ) · เก็บใน Supabase secrets เท่านั้น

### 4.2 Deploy webhook
```bash
supabase secrets set LINE_CHANNEL_SECRET=<channel secret>
supabase secrets set LINE_CHANNEL_ACCESS_TOKEN=<long-lived token>
supabase functions deploy line-webhook --no-verify-jwt
```
- `SITE_URL` ใช้ค่าเดียวกับข้อ 3.3 (ไม่ตั้งก็ได้ ค่าเริ่มต้น `https://naraflood.com`)
- `--no-verify-jwt` จำเป็น เพราะ LINE ไม่ส่ง JWT ของ Supabase มา · ฟังก์ชันตรวจลายเซ็น `X-Line-Signature` เองแทน

กลับไปที่แท็บ **Messaging API** ในคอนโซล:
- Webhook URL = `https://tnvzeahfugmmrydtnsdv.supabase.co/functions/v1/line-webhook` → กด **Verify** ต้องได้ **Success**
- เปิด **Use webhook** · ปิด **Webhook redelivery**

### 4.3 ติดตั้ง rich menu (จากเครื่องตัวเอง)
```bash
node line-oa/setup-richmenu.mjs --dry-run
LINE_CHANNEL_ACCESS_TOKEN=<long-lived token> node line-oa/setup-richmenu.mjs
```
ต้องเห็น ✓ ครบทุกขั้น (ตรวจรูปแบบ → สร้าง → อัปโหลดรูป → ตั้งเป็นค่าเริ่มต้น → ลบเมนูเก่า) · รันซ้ำได้ทุกครั้งที่แก้ `line-oa/richmenu.json` หรือรูป

### 4.4 ใส่ลิงก์ในเว็บ
1. แก้ `const LINE_OA_ID = ''` ใน `alert.html` เป็น Basic ID (รวม `@`) → การ์ด "ถามสถานการณ์ผ่าน LINE" จะโผล่เหนือการ์ด Telegram
2. ดาวน์โหลด QR จาก OA Manager (Home → Add friends → QR code) บันทึกเป็น `line-qr.png` ที่รากของ repo (ไม่มีไฟล์ = การ์ดแสดงแค่ปุ่ม)
3. push ขึ้น `main`
4. (ไม่บังคับ) ยื่นขอ **บัญชีรับรอง** ที่ OA Manager → Settings → Account verification ในนามหน่วยงาน

### 4.5 Checklist ทดสอบกับบัญชีจริงหลัง deploy
1. ปุ่ม **Verify** ในคอนโซลได้ Success
2. เพิ่มเพื่อน → ได้ข้อความต้อนรับ **1 ข้อความ** (ถ้าได้ 2 แปลว่ายังไม่ได้ปิด Greeting message ในข้อ 4.1)
3. กดปุ่ม rich menu ครบ 6 ปุ่ม · ส่งตำแหน่ง · พิมพ์ทุกคำ: `สถานการณ์น้ำ` `ศูนย์พักพิง` `ใกล้ฉัน` `ฝน` `ช่วยเหลือ` `เตือน` `สถานะ` `หยุด` `สวัสดี`
4. ยิง POST ปลอมไม่มีลายเซ็น ต้องได้ `401`:
   ```bash
   curl -i -X POST https://tnvzeahfugmmrydtnsdv.supabase.co/functions/v1/line-webhook -d '{"events":[]}'
   ```
5. เปิด `map.html`, `shelter.html`, `check.html` จากเมนูบนมือถือจริง ว่าแผนที่และการขอตำแหน่งทำงานในเบราว์เซอร์ของ LINE
   ถ้าหน้าไหนขอตำแหน่งไม่ได้ ให้เติม `?openExternalBrowser=1` ท้าย uri ของหน้านั้นใน `line-oa/richmenu.json` แล้วรันข้อ 4.3 ใหม่

ดู log ของฟังก์ชันได้ที่ Supabase Dashboard → Edge Functions → line-webhook → Logs (ขึ้น `line reply failed` พร้อมเหตุผลจาก LINE ถ้าตอบไม่สำเร็จ)

> เฟสถัดไป (ยังไม่ทำ): ส่งเตือนผ่าน LINE ถึง "ผู้ส่งต่อ" ไม่เกิน ~30 คน (ผู้ใหญ่บ้าน กำนัน อปท.) ด้วยกฎ `line:<userId>`
> ต้องแก้ `notify-water` ให้รองรับ `line:` และคุมโควตา · ผู้ใช้พิมพ์ `สถานะ` ในแชทเพื่อดู userId ของตัวเองได้แล้วตั้งแต่ตอนนี้

---

## แหล่งข้อมูลภายนอกที่ระบบใช้ (ไม่ต้อง deploy — เป็น public API)
สสน. thaiwater.net · Open-Meteo · GISTDA flood API · ปภ. ArcGIS (CCTV) · กรมชลประทาน telerid  
สถานะความพร้อมของแหล่งเหล่านี้ดูได้ที่ **admin.html → Data Health**
