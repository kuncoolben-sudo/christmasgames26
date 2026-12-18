# Christmas Reindeer Race — Santa's Gift Rescue (กวางเรนเดียร์แข่งคริสต์มาส: ภารกิจกู้ของขวัญของซานตา)

> **ฉบับแปลภาษาไทยของ [`README.md`](README.md)** — ต้นฉบับภาษาอังกฤษเป็นฉบับหลัก หากเนื้อหาสองฉบับไม่ตรงกันให้ยึดฉบับภาษาอังกฤษ
> เอกสารที่มีฉบับไทย: [GDD](docs/th/GDD.md) · [GDD เกมปีใหม่](docs/th/GDD_NEW_YEAR.md) · [การ์ดคำตอบ](docs/th/CARDS.md) ·
> [การ deploy](docs/th/DEPLOYMENT.md) · [รายงาน Phase 6](docs/th/PHASE6_REPORT.md) — ส่วนเอกสารอื่นยังเป็นภาษาอังกฤษ

เกมคริสต์มาสบนเว็บเพื่อการศึกษาสำหรับใช้ในห้องเรียน สไตล์การ์ตูน 3 มิติเต็มรูปแบบ เรื่องราวคือกริ้นช์ (Grinch) เอาชนะซานตาและขโมยของขวัญทั้งหมดไป
**กวางเรนเดียร์ 10 ทีม** ช่วยซานตาไล่ตามและชิงของขวัญคืนผ่านสามกิจกรรม ได้แก่
**Christmas Emoji Challenge** (คำศัพท์ภาษาอังกฤษพร้อมเสียงออกเสียง), **Santa's Picture Quiz** (ภาษาไทย ตัวเลือกเป็นรูปภาพสี่ภาพ) และ
**Battle of Christmas** (บอสที่ทุกทีมร่วมกันสู้ มี HP 100) นักเรียนไม่ต้องแตะอุปกรณ์เลย แต่ละทีมหมุน **การ์ด QR** ที่พิมพ์ไว้เพื่อแสดงตัวเลือก A, B, C หรือ D
แล้วครูใช้โทรศัพท์เครื่องเดียวสแกนการ์ดทั้งหมด

**เกมที่สอง *New Year Countdown Race*** เล่นด้วยการ์ด โทรศัพท์ แดชบอร์ด และกติกาชุดเดิม: เมฆฝนกลูมมี่ (Gloomy) กลืนพลุทั้งเมืองและแช่แข็งนาฬิกา
ตัวละครแบบตัวต่อสิบทีมจึงต้องแข่งกันไปที่หอนาฬิกาเพื่อพาเที่ยงคืนกลับมา (12 + 12 + 8 ข้อ ประมาณหนึ่งชั่วโมง) ครูเลือกเกมตอนสร้างเกม
([`docs/th/GDD_NEW_YEAR.md`](docs/th/GDD_NEW_YEAR.md))

| หน้าจอ | เส้นทาง (Route) | อุปกรณ์ |
| --- | --- | --- |
| หน้าจอเกมหลัก | `/display` | คอมพิวเตอร์ / โปรเจกเตอร์ในห้องเรียน |
| แดชบอร์ดครู | `/teacher` | แล็ปท็อปของครู |
| ตัวสแกน QR | `/scanner` | โทรศัพท์ของครู |
| Scanner Lab | `/lab` | โทรศัพท์เครื่องใดก็ได้ — ใช้ลองการ์ดที่พิมพ์ ไม่ต้องมีเกม |
| ดูตัวอย่างเนื้อเรื่อง | `/story` | คอมพิวเตอร์เครื่องใดก็ได้ — เล่นหนังตอนเปิดเรื่องและตอนจบของทั้งสองเกม ไม่ต้องมีเกม |
| ทดสอบเสียง | `/sounds` | คอมพิวเตอร์เครื่องใดก็ได้ — เล่นเสียงทุกเสียงในเกม ไม่ต้องมีเกม |

เซิร์ฟเวอร์เป็นผู้ตัดสินสถานะของเกมเพียงผู้เดียว ส่วนสามหน้าจอเป็นเพียงมุมมองที่ส่งคำสั่งและแสดงภาพสถานะ (snapshot) ผ่าน Socket.IO

## สถานะ

**Phase 1 (รากฐาน) เสร็จสมบูรณ์และผ่านการทดสอบแล้ว** — monorepo, สัญญากลาง (shared contract), เซิร์ฟเวอร์ที่เป็นผู้ตัดสิน, การล็อกอินครู,
การจับคู่อุปกรณ์แบบใช้ครั้งเดียว, โปรโตคอลเรียลไทม์พร้อมการเชื่อมต่อใหม่อัตโนมัติ, สคีมา PostgreSQL, สามหน้าจอเว็บ
และการทดสอบแบบ end-to-end ในเบราว์เซอร์ ([`docs/PHASE1_REPORT.md`](docs/PHASE1_REPORT.md))

**Phase 2 (การ์ด QR และการตรวจจับ A/B/C/D) สร้างและทดสอบแล้ว แต่เจ้าของโครงการยังต้องทดสอบกับ iPhone จริง**
การ์ดประจำทีม 10 ใบพร้อมพิมพ์ (ใบละ A4 สี่แผ่น อยู่ใน [`print/cards`](print/cards)), ตัวอ่านการ์ด
(zxing-wasm ใน worker, การตรวจจุดเพื่อปฏิเสธการ์ดที่ประกอบผิด, การโหวตให้การอ่านนิ่ง), หน้าจอกล้องของโทรศัพท์สแกนเนอร์
และ **Scanner Lab** สำหรับทดสอบระยะ ได้ตรวจสอบกับภาพกล้องสังเคราะห์ กับไฟล์พิมพ์จริง และใน Chromium จริงที่ใช้กล้องเล่นภาพการ์ดที่พิมพ์ไว้ —
แต่ **ยังไม่ได้** ทดสอบกับโทรศัพท์จริง เริ่มอ่านที่
[`docs/th/CARDS.md`](docs/th/CARDS.md) (พิมพ์ ประกอบ ทดสอบ) และ [`docs/PHASE2_REPORT.md`](docs/PHASE2_REPORT.md)

**Phase 3 (แบบทดสอบทั้งสองชุด การรับคำตอบ และการให้คะแนน) สร้างและทดสอบแล้ว** เซิร์ฟเวอร์รับคำตอบของแต่ละทีมจากโทรศัพท์สแกนเนอร์
— หรือจากช่องทางสำรอง *Enter answer* ของครู — ตรวจกับเฉลยของตัวเอง เก็บคำตอบได้หนึ่งคำตอบต่อทีมต่อข้อ ให้คะแนน (10 คะแนน; ในรอบบอสให้ความเสียหายต่อบอส 10 หน่วย)
และให้ครู *เปิดคำตอบใหม่ (reopen)* ได้ โปรเจกเตอร์แสดงคำถามของแต่ละกิจกรรม (อีโมจิ ภาพสี่ภาพ คำถามบอส) และเปิดเผยเฉลยกับผลของแต่ละทีม
เฉพาะเมื่อครูสั่งเฉลยเท่านั้น หลักฐาน ข้อจำกัด และสิ่งที่เจ้าของยังต้องทำ:
[`docs/PHASE3_REPORT.md`](docs/PHASE3_REPORT.md) ภาพทั้ง 40 ภาพของ Picture Quiz เป็น **ภาพตัวอย่างที่สร้างขึ้น**
และเสียงออกเสียงคำศัพท์ตอนนี้ใช้ **เสียงของเบราว์เซอร์เอง** — ทั้งสองข้อเป็นข้อจำกัดที่บันทึกไว้แล้ว

**Phase 4 (การแข่งแบบ 3 มิติ การสู้บอสร่วมกัน และโพเดียม) สร้างและทดสอบแล้ว** หลังจบแต่ละกิจกรรม โปรเจกเตอร์จะเล่นการแข่งสั้น ๆ แบบ 3 มิติ
ซึ่งกวางของแต่ละทีมวิ่งไปข้างหน้าตามคำตอบที่ถูกของทีมนั้น พร้อมป้ายชื่อ เหรียญรางวัล และคำบรรยายหนึ่งบรรทัด
Battle of Christmas วางคำถามไว้ข้างสนามประลองของกริ้นช์ ซึ่งทุกคำตอบที่ถูกคือการโจมตีบอสตัวเดียวที่ทุกทีมใช้ร่วมกัน (HP 100)
เกมจบที่โพเดียมพร้อมรางวัลสามรางวัล เซิร์ฟเวอร์เป็นผู้ตัดสินทุกตำแหน่ง ทุกอันดับ และทุกการโจมตี ส่วนหน้าจอแค่เล่นภาพตามนั้น
หลักฐาน ตัวเลขที่วัดได้ ข้อจำกัด และสิ่งที่เจ้าของยังต้องตรวจ: [`docs/PHASE4_REPORT.md`](docs/PHASE4_REPORT.md)

**Phase 5 (หนังตอนเปิดเรื่องและตอนจบ เสียง และโมเดลซานตา) สร้างและทดสอบแล้ว** บทเรียนเริ่มและจบด้วยหนัง 3 มิติสั้น ๆ สองเรื่องที่โปรเจกเตอร์เล่น:
*ตอนเปิดเรื่อง* ยาว 61 วินาที (เลื่อนของซานตาเหนือหมู่บ้าน กับดักลูกบอลหิมะของกริ้นช์ ของขวัญที่ถูกขโมย กวางทั้งสิบรวมพลัง) และ
*ตอนจบ* ยาว 67 วินาที (กริ้นช์ที่พ่ายแพ้หรือแค่หมดแรง ซานตาเดินไปหาพร้อมของขวัญ หัวใจของกริ้นช์โตขึ้นสามเท่า
ของขวัญกลับคืนมา หมู่บ้านสว่างไสวใต้พลุและแสงเหนือ ทุกคนยืนเรียงแถว) คำบรรยายทุกบรรทัดเป็นภาษาอังกฤษ มีบรรทัดภาษาไทยอยู่ข้างใต้
และผู้ชมที่ตั้งค่าลดการเคลื่อนไหว (reduced motion) จะเห็นแต่ละช็อตเป็นภาพนิ่งหนึ่งภาพ ชุดเสียง 30 เสียงต้นฉบับ
(เพลงวนซ้ำ 8 เพลง เอฟเฟกต์และเสียงบรรยากาศ 22 เสียง) เล่นโดยระบบเสียงที่ตามเกมไป: มีเพลงให้ทุกเฟส มีเสียงให้ทุกเหตุการณ์
และมีเพลงกับเอฟเฟกต์ของหนังเอง ควรดูหนังทั้งสองเรื่องที่ `/story` และลองฟังทุกเสียงที่ `/sounds` ก่อนสอนจริง
หลักฐาน ตัวเลขที่วัดได้ ข้อจำกัด และสิ่งที่เจ้าของยังต้องทำ:
[`docs/PHASE5_REPORT.md`](docs/PHASE5_REPORT.md) **โมเดล 3 มิติทุกตัวยังเป็นของชั่วคราวที่สร้างจากโค้ด ไม่ใช่งานของศิลปิน
เสียงถูกตรวจด้วยการวัดค่าเท่านั้น ยังไม่มีใครฟัง เสียงออกเสียงคำศัพท์ยังเป็นเสียงของเบราว์เซอร์เอง (ยังไม่มีไฟล์เสียงอัด)
และอัตราเฟรมวัดได้เฉพาะแบบเรนเดอร์ด้วยซอฟต์แวร์ ยังไม่ได้วัดบนคอมพิวเตอร์ห้องเรียนจริง**

**Phase 6 (การทดสอบรวมระบบและการ deploy บนคลาวด์) สร้างและทดสอบแล้ว — แต่ยังไม่ได้ deploy อะไรเลย** ตอนนี้เซิร์ฟเวอร์ที่ **build แล้ว**
รันแบบเดียวกับที่ Render รัน กับ PostgreSQL จริง ในชุดทดสอบอัตโนมัติ (`npm run smoke:prod` ซึ่งเป็นส่วนหนึ่งของ CI) ได้แก่ การปฏิเสธการตั้งค่าที่ไม่ปลอดภัย
การรัน migration ก่อนเริ่มเซิร์ฟเวอร์ การเล่นบทเรียนทั้งบทแล้วตรวจกับฐานข้อมูล การรอดจากการ deploy และการ crash กลางคำถาม
ฐานข้อมูลที่ปฏิเสธแล้วเงียบหายไป เซิร์ฟเวอร์สองตัวที่ทำงานทับกันบนฐานข้อมูลเดียว และเครือข่ายที่บล็อก WebSocket งานนี้พบและแก้ข้อบกพร่องจริงหลายข้อ
(ไม่เคยมีตัวสำรองแบบ long-polling; การ deploy อาจทำให้อุปกรณ์ได้บทเรียนเวอร์ชันเก่า; การเขียนที่ถูกปฏิเสธเพียงครั้งเดียวอาจทำให้ทั้งฐานข้อมูลถูกมองว่าเขียนไม่ได้;
บทเรียนที่ไม่มีใครใช้ไม่เคยถูกคืนหน่วยความจำ) ทั้งหมดมีเทสต์กันการย้อนกลับ สคริปต์ทดสอบโหลดเล่นได้ถึง 40 ห้องเรียนพร้อมกัน (`npm run load`)
ตอนนี้ web build ล็อกหน้าเว็บให้คุยได้เฉพาะเซิร์ฟเวอร์เกมของตัวเอง (CSP `connect-src`) `render.yaml` รัน migration ก่อน deploy ทุกครั้ง
และ `npm run smoke:remote` — ซึ่งเป็น workflow บน GitHub ที่กดรันเองได้ด้วย — จะบอกภายในหนึ่งนาทีว่าการ deploy จริงบน Vercel + Render + Supabase เชื่อมต่อถูกต้องหรือไม่
**ยังไม่มีโปรเจกต์ Supabase เซอร์วิส Render หรือโปรเจกต์ Vercel เลย และยังไม่เคยลอง deploy จริง ลองกับ iPhone จริง โปรเจกเตอร์ในห้องเรียน หรือ Wi-Fi ของโรงเรียน**
หลักฐาน ตัวเลข และรายการของเจ้าของ: [`docs/th/PHASE6_REPORT.md`](docs/th/PHASE6_REPORT.md);
วิธี deploy และตรวจสอบ: [`docs/th/DEPLOYMENT.md`](docs/th/DEPLOYMENT.md)

<p>
  <img src="docs/screenshots/05-display-lobby.png" alt="หน้าจอเกมหลักในล็อบบี้" width="49%">
  <img src="docs/screenshots/12-teacher-panel-answers-open.png" alt="แผงควบคุมของครูขณะที่เปิดรับคำตอบ" width="49%">
</p>

<p>
  <img src="docs/screenshots/16-display-race-emoji.png" alt="การแข่งกวางแบบ 3 มิติหลัง Emoji Challenge พร้อมป้ายชื่อและเหรียญของแต่ละทีม" width="49%">
  <img src="docs/screenshots/19-display-boss-battle.png" alt="Battle of Christmas: คำถามข้างสนามประลองของกริ้นช์และมิเตอร์พลังที่ใช้ร่วมกัน" width="49%">
</p>

## เริ่มต้นอย่างรวดเร็ว

ข้อกำหนด: **Node.js ≥ 22.22** (ดู `.nvmrc`) ไม่ต้องใช้ฐานข้อมูลสำหรับการพัฒนาในเครื่อง

```bash
npm install
npm run dev          # game server on :8787, web app on :5173
```

เปิด <http://localhost:5173/teacher> แล้วล็อกอินด้วยบัญชีสำหรับพัฒนา **`teacher` / `reindeer`** บัญชีนี้ถูกสร้างเฉพาะในโหมดพัฒนา
ที่ใช้ in-memory store (ไม่มี `DATABASE_URL`) เท่านั้น และไม่มีทางมีอยู่ใน production หรือเมื่อใช้ฐานข้อมูลจริง สร้างเกมหนึ่งเกม
แล้วที่หัวข้อ *Connect devices* กด *Show pairing code* สำหรับ **Main screen** และ **Scanner phone**: พิมพ์รหัส 6 ตัวอักษรบนอุปกรณ์
หรือเปิดลิงก์ / สแกน QR ที่อยู่ข้างรหัส ในโหมดพัฒนาหน้าเว็บทำงานบน `localhost` เท่านั้น iPhone เปิดกล้องได้เฉพาะผ่าน HTTPS
ดังนั้นการลองการ์ดที่พิมพ์กับโทรศัพท์จริงต้องทำผ่าน Scanner Lab บนหน้า https — ดู [`docs/th/CARDS.md` ข้อ 8](docs/th/CARDS.md) และ
[`docs/th/DEPLOYMENT.md` ข้อ 8](docs/th/DEPLOYMENT.md)

## คำสั่งที่ใช้ประจำ

```bash
npm run check        # typecheck + lint + all tests (no browser) — run before every push
npm run build        # server bundle + web build
npm run e2e          # builds both apps and drives real Chromium contexts, camera included (needs Chromium)
npm run smoke:prod   # the BUILT server in production mode against a real PostgreSQL (needs TEST_DATABASE_URL)
npm run load         # whole classes at once, reconnect storm, memory (needs TEST_DATABASE_URL)
npm run smoke:remote -- --api <server URL> --web <web URL>   # checks a DEPLOYED site (docs/DEPLOYMENT.md §9)
npm run db:migrate   # apply supabase/migrations to DATABASE_URL
npm run cards:build  # regenerate the print-ready cards in print/ from content/teams.json (needs Chromium)
npm run cards:verify # read the real print PDFs back like a camera would (needs poppler-utils)
npm run images:samples # redraw the 40 sample pictures of the picture quiz (needs Chromium)
```

เทสต์ฐานข้อมูลรันบน PGlite ได้ทันที ตั้งค่า `TEST_DATABASE_URL` หากต้องการรันบน PostgreSQL จริงด้วย
(ดู [`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md#5-test-data-and-tooling-notes))

## โครงสร้างของ repository

```text
apps/server     authoritative backend (Node 22, Express 5, Socket.IO, PostgreSQL)
apps/web        React 19 + Vite + Tailwind 4 SPA (and the Three.js scenes): /teacher, /display, /scanner, /lab
packages/shared types, zod schemas and constants shared by both sides (@reindeer/shared)
packages/cards  the answer cards: layout, artwork, print files (@reindeer/cards)
packages/vision the card reader: finds the cards in a camera picture and reads the letter (@reindeer/vision)
print/          the ten team cards as print-ready PDFs (4 × A4 each) and previews
content/        sample teams and questions (data, never hard-coded in components)
scripts/        helper scripts (the sample-picture generator)
supabase/       forward-only SQL migrations
e2e/            Playwright end-to-end run
ops/            production-mode integration tests, the deployed-site smoke test and the load test (@reindeer/ops)
docs/           game design + technical documentation
```

(คำอธิบายในบล็อกข้างบนคงเป็นภาษาอังกฤษตามต้นฉบับ: `apps/server` = แบ็กเอนด์ที่เป็นผู้ตัดสิน, `apps/web` = เว็บแอป React,
`packages/shared` = ชนิดข้อมูลและค่าคงที่ที่ใช้ร่วมกัน, `packages/cards` = การ์ดคำตอบ, `packages/vision` = ตัวอ่านการ์ด,
`print/` = การ์ด 10 ทีมในรูป PDF พร้อมพิมพ์, `content/` = ทีมและคำถามตัวอย่าง, `supabase/` = SQL migration แบบไปข้างหน้าอย่างเดียว,
`e2e/` = การทดสอบ Playwright, `ops/` = การทดสอบรวมระบบแบบ production, smoke test ของเว็บที่ deploy แล้ว และ load test, `docs/` = เอกสารออกแบบเกมและเอกสารเทคนิค)

## เอกสาร

เริ่มที่ [`CLAUDE.md`](CLAUDE.md) (การตัดสินใจที่ตรึงแล้วและกฎการทำงาน) และ
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) แล้วอ่านต่อ:
[GDD](docs/th/GDD.md) · [ฐานข้อมูล](docs/DATABASE.md) · [โปรโตคอลเรียลไทม์](docs/REALTIME_PROTOCOL.md) ·
[State machine](docs/STATE_MACHINE.md) · [ความปลอดภัย](docs/SECURITY.md) · [การ deploy](docs/th/DEPLOYMENT.md) ·
[ความเสี่ยงและการทดสอบ](docs/RISKS_AND_TESTING.md) · [Design system](docs/DESIGN_SYSTEM.md) ·
[การ์ดคำตอบ](docs/th/CARDS.md) · [รายงาน Phase 1](docs/PHASE1_REPORT.md) · [รายงาน Phase 2](docs/PHASE2_REPORT.md) ·
[รายงาน Phase 3](docs/PHASE3_REPORT.md) · [รายงาน Phase 4](docs/PHASE4_REPORT.md) ·
[รายงาน Phase 5](docs/PHASE5_REPORT.md) · [รายงาน Phase 6](docs/th/PHASE6_REPORT.md)

(ลิงก์ที่ชี้ไป `docs/th/` มีฉบับแปลภาษาไทย ส่วนที่เหลือยังเป็นภาษาอังกฤษ)

## หมายเหตุเรื่องเนื้อหาและสิทธิ์การใช้งาน

* คำถามใน `content/` เป็น **เนื้อหาตัวอย่าง** เท่านั้น repository นี้เป็นสาธารณะ จึงต้องไม่ commit เฉลยจริงไว้ที่นี่
  ([`docs/SECURITY.md`](docs/SECURITY.md) ข้อ 7)
* กริ้นช์เป็นตัวละครที่มีลิขสิทธิ์คุ้มครอง เกมจึงต้องมีการออกแบบตัวละครต้นฉบับก่อนเผยแพร่สู่สาธารณะ
  ([`docs/RISKS_AND_TESTING.md`](docs/RISKS_AND_TESTING.md) R19)
