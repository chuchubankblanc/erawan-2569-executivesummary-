# เปิดใช้ dashboard แบบต้อง login (Cloudflare Pages + Cloudflare Access)

ผลลัพธ์: เว็บ `https://<ชื่อโปรเจกต์>.pages.dev` ที่เปิดได้เฉพาะ 10 คนตามรายชื่ออีเมล
ผู้ใช้กรอกอีเมล → ได้รหัส 6 หลักทางอีเมล → เข้าดูได้ (ไม่ต้องแจก/จำรหัสผ่าน)
Cloudflare Zero Trust แผนฟรีรองรับได้ถึง 50 ผู้ใช้ และมี log ว่าใครเข้าเมื่อไร

> ชื่อเมนูใน Cloudflare อาจเปลี่ยนเล็กน้อยตามเวอร์ชันหน้าเว็บ ถ้าไม่ตรงให้ค้นหาจากชื่อในวงเล็บ

## 0. ปิดช่องทางสาธารณะเดิมก่อน (สำคัญ)
ตอนนี้ repo และ GitHub Pages เป็นสาธารณะ ใครก็เปิดไฟล์ข้อมูลได้ แม้จะมีหน้า login แล้วก็ตาม
1. GitHub → repo นี้ → **Settings → Pages** → Source: **None** (ปิด GitHub Pages)
2. **Settings → General → Danger Zone → Change repository visibility → Private**
   (ประวัติ commit เก่าที่มีไฟล์ข้อมูลจะเป็นส่วนตัวไปด้วย)

## 1. สร้างเว็บบน Cloudflare Pages
1. สมัคร/เข้าสู่ระบบ https://dash.cloudflare.com
2. **Workers & Pages → Create → Pages → Connect to Git** → เลือก GitHub แล้วอนุญาตให้เห็น repo `erawan-2569-executivesummary-`
3. ตั้งค่า build:
   - Framework preset: **None**
   - Build command: *(เว้นว่าง)*
   - Build output directory: **`docs`**
4. **Save and Deploy** → ได้ลิงก์ `https://<ชื่อโปรเจกต์>.pages.dev`
   - หน้า Executive Summary: `/` · หน้า BLS: `/bls/`
   - ทุกครั้งที่ push ขึ้น `main` Cloudflare จะ deploy ใหม่เอง

## 2. ใส่ประตู login (Cloudflare Access)
1. **Zero Trust** (เมนูซ้ายของ dash.cloudflare.com) → ครั้งแรกให้ตั้งชื่อทีม และเลือกแผน **Free**
2. **Settings → Authentication → Login methods** → ตรวจว่ามี **One-time PIN** (ปกติเปิดไว้แล้ว)
3. **Access → Applications → Add an application → Self-hosted**
   - Application name: `Erawan BLS 2569`
   - Session duration: `24 hours` (หรือตามต้องการ)
   - Application domain: `<ชื่อโปรเจกต์>.pages.dev` (เว้น path ว่าง = ป้องกันทั้งเว็บ; ถ้าจะป้องกันเฉพาะหน้า BLS ใส่ path `bls`)
   - เพิ่มอีกแถว: `*.<ชื่อโปรเจกต์>.pages.dev` เพื่อป้องกันลิงก์ preview ด้วย
4. **Add a policy**
   - Policy name: `ผู้ได้รับอนุญาต 10 คน` · Action: **Allow**
   - Include → **Emails** → ใส่อีเมล 10 คน (8 มูลนิธิ + admin เอราวัณ + ผอ.เอราวัณ)
5. Save → ลองเปิดลิงก์ในหน้าต่าง incognito: ต้องเจอหน้า Cloudflare ให้กรอกอีเมล

## 3. งานประจำ
- เพิ่ม/ถอดสิทธิ์: แก้รายชื่ออีเมลใน policy (มีผลทันที ไม่ต้อง deploy ใหม่)
- ดูว่าใครเข้า: Zero Trust → **Logs → Access**
- อัปเดตข้อมูลเดือนใหม่: รัน `scripts/build_data.py` / `scripts/build_bls.py` แล้ว push ตามปกติ

## หมายเหตุ
- ไฟล์ Excel ที่มีเลขปฏิบัติการ ยังไม่ขึ้นเว็บนี้ (อยู่นอก repo) ส่งให้แต่ละมูลนิธิแยก
- `docs/_headers` และ `docs/robots.txt` กันไม่ให้ search engine เก็บหน้า
- ส่วน "ตัวอย่างเคส" ของหน้า BLS ใช้ไฟล์ `docs/bls/data/examples.json` ซึ่งยังไม่ขึ้น repo; ถ้าต้องการแสดงบนเว็บนี้ หลัง repo เป็น private แล้วค่อยเอาบรรทัดนั้นออกจาก `.gitignore`

## Worker `erawan-2569-data` (ที่ใช้จริง)
- `wrangler.jsonc` ให้ Worker เสิร์ฟเฉพาะโฟลเดอร์ `docs/`
- `docs/.assetsignore` ไม่เอาหน้า Executive Summary (`index.html`, `data/`) ขึ้น Cloudflare
- `docs/_redirects` ลิงก์ที่ไม่มี `/bls` จะถูกพาไป `/bls/`
- ลิงก์ที่แจก: `https://erawan-2569-data.chaithawat-emer-work.workers.dev/bls/`

## Worker `erawan-2569-hosp` (หน้าการนำส่งโรงพยาบาล · เฉพาะศูนย์เอราวัณ)

- ไฟล์หน้าเว็บอยู่ในโฟลเดอร์ `hosp/` (แยกจาก `docs/` ที่ Worker BLS ใช้ หน้า BLS จึงมองไม่เห็นหน้านี้)
- สร้างข้อมูล: `python scripts/build_hosp.py <โฟลเดอร์ไฟล์รายเดือน .xlsx>` แล้ว `python scripts/build_site.py --page hosp`
- ชื่อ รพ. รวมด้วย `config/hospital_map.csv` และแบ่งประเภทด้วย `config/hospital_types.csv`
- Cloudflare: Create application → Import a repository → repo นี้ branch `main`
  - Project name `erawan-2569-hosp` · Build command เว้นว่าง · Deploy command `npx wrangler deploy --config wrangler.hosp.jsonc`
- Access: สร้าง policy ใหม่ (Include → Emails รายคน) แยกจาก policy ของ BLS แล้วผูกกับ Worker นี้ · Login method ใช้ One-time PIN
- ถ้า GitHub Pages ตั้ง Source เป็นราก repo หน้า `hosp/` จะเปิดได้โดยไม่ login ให้ตั้งเป็น `/docs` หรือ None
