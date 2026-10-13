# SubSub — คู่มือติดตั้งและรันโปรเจกต์ (สำหรับทีม)

> อัปเดต 12 ต.ค. 2569 · repo: `github.com/phasini2546/subsub-frontend` **branch `my-work`**
> ใน branch นี้มี 2 โฟลเดอร์: `subsub-frontend/` (React + Vite) และ `subsub-backend/` (NestJS + Prisma + PostgreSQL)

---

## 0. ภาพรวมการทำงาน

```
มือถือ (LINE) ──► liff.line.me/2010743300-aL31Gvq4
                     │
                     ▼
              ngrok (https://unknown-aviator-imaginary.ngrok-free.dev)
                     │
                     ▼
     frontend  Vite  localhost:5173 ──(proxy /api)──► backend  NestJS  localhost:3000
                                                              │
                                                              ▼
                                                       PostgreSQL  localhost:5432
```

- frontend เรียก backend ผ่าน path `/api/...` เสมอ (Vite proxy ส่งต่อไป port 3000)
- รูปสลิปเก็บใน `subsub-backend/uploads/slips/` เปิดดูที่ `/api/uploads/slips/<ไฟล์>.jpg`
- งานรายวัน (หมุนรหัสเชิญ / เตะคนค้างชำระ 10 วัน / ตัดคนที่ถึงวันออก / แจ้งเตือน LINE) backend รันเองทุก 1 ชม. ไม่ต้องตั้ง cron

---

## 1. โปรแกรมที่ต้องมี

| โปรแกรม | หมายเหตุ |
|---|---|
| **Git** | |
| **Node.js 22 ขึ้นไป** | เช็คด้วย `node -v` |
| **PostgreSQL 16+** | ติดตั้งในเครื่อง หรือใช้ Docker (`docker compose up -d` ใน `subsub-backend`) |
| DBeaver | ไม่บังคับ ใช้ดูข้อมูลใน DB |

---

## 2. โหลดโค้ด

```bat
cd C:\Users\<ชื่อเครื่อง>\Desktop
git clone -b my-work https://github.com/phasini2546/subsub-frontend.git subsub
cd subsub
```

---

## 3. ตั้งค่า Backend

### 3.1 ติดตั้ง package
```bat
cd subsub-backend
npm install
```

### 3.2 สร้าง database
เปิด DBeaver หรือ pgAdmin → สร้าง database ชื่อ **`subsub`**
(ถ้าใช้ Docker: `docker compose up -d` จะสร้างให้เอง user/รหัส = `subsub`/`subsub`)

### 3.3 สร้างไฟล์ `.env`
```bat
copy .env.example .env
notepad .env
```
แก้ให้เป็นแบบนี้ (สำหรับรันในเครื่องตัวเอง โดยยังไม่ใช้ LINE):
```env
DATABASE_URL="postgresql://postgres:<รหัส postgres ของเครื่องคุณ>@localhost:5432/subsub?schema=public"
PORT=3000
CORS_ORIGINS="http://localhost:5173"
LINE_LOGIN_CHANNEL_ID="2010743300"
LINE_MESSAGING_ACCESS_TOKEN=""
DEV_AUTH_BYPASS=true
```
- `DEV_AUTH_BYPASS=true` = ไม่ต้อง login LINE (ใช้ผู้ใช้จำลอง) — ใช้ตอนพัฒนาในเครื่อง
- `LINE_MESSAGING_ACCESS_TOKEN` เว้นว่างได้ (ระบบจะไม่ส่ง LINE จริง แค่ log ไว้)
  ถ้าต้องการ token ให้ขอจากเพื่อนทาง**แชทส่วนตัว** ห้ามโพสต์ในกลุ่ม/ห้าม commit

### 3.4 สร้างตารางใน DB
```bat
npx prisma migrate dev
```
จะ apply migration `_init` และ `_align_v5` แล้ว generate Prisma Client ให้

### 3.5 รัน backend
```bat
npm run start:dev
```
ต้องขึ้น `SubSub backend running on http://localhost:3000/api`

---

## 4. ตั้งค่า Frontend

เปิด terminal **หน้าต่างใหม่** (backend ต้องรันค้างไว้)

```bat
cd C:\Users\<ชื่อเครื่อง>\Desktop\subsub\subsub-frontend
npm install
notepad .env.local
```
ใส่ในไฟล์ `.env.local` (สร้างใหม่):
```env
VITE_API_URL=/
VITE_LIFF_ID=
```
- `VITE_API_URL=/` = ใช้ backend จริง (ถ้าเว้นว่าง จะกลับไปใช้ mock/localStorage)
- `VITE_LIFF_ID` เว้นว่าง = ไม่ใช้ LINE ตอนรันในเครื่อง (คู่กับ `DEV_AUTH_BYPASS=true`)

รัน:
```bat
npm run dev
```
เปิด **http://localhost:5173** → ใช้งานได้เลย ข้อมูลบันทึกลง PostgreSQL ของเครื่องตัวเอง

---

## 5. ทดสอบผ่าน LINE บนมือถือ (เครื่องที่เปิด ngrok เท่านั้น)

> บัญชี ngrok ฟรีมีโดเมนได้แค่ 1 อัน และ LIFF ชี้ไปที่โดเมนของเครื่อง **Sepii**
> → ทดสอบผ่าน LINE ให้ใช้เครื่อง Sepii ที่เปิดไว้ (เปิด `https://liff.line.me/2010743300-aL31Gvq4`)
> ถ้าจะเปิดจากเครื่องตัวเอง ต้องตกลงกันก่อน เพราะต้องเปลี่ยน Endpoint URL ของ LIFF

ค่าที่เครื่องที่เปิดผ่าน LINE ใช้:

`subsub-backend/.env`
```env
LINE_LOGIN_CHANNEL_ID="2010743300"
LINE_MESSAGING_ACCESS_TOKEN="<ขอทางแชทส่วนตัว>"
DEV_AUTH_BYPASS=false
```
`subsub-frontend/.env.local`
```env
VITE_API_URL=/
VITE_LIFF_ID=2010743300-aL31Gvq4
```
ngrok (`ngrok config edit`):
```yaml
version: "2"
authtoken: <authtoken ของบัญชี ngrok>
tunnels:
  web:
    proto: http
    addr: 5173
```
รัน 3 หน้าต่างค้างไว้พร้อมกัน:

| หน้าต่าง | คำสั่ง | ต้องเห็น |
|---|---|---|
| Backend | `npm run start:dev` | `SubSub backend running on ...` |
| Frontend | `npm run dev` | `Local: http://localhost:5173/` |
| ngrok | `ngrok start --all` | `Session Status online` |

โควตา ngrok ฟรี: 20,000 request + 1 GB / เดือน → ไม่ใช้ก็ปิด ngrok (Ctrl+C)
ถ้าจะให้หลายคนทดสอบ ใช้ `npm run build` + `npx vite preview --port 5173` แทน `npm run dev` (ประหยัด request ~5–10 เท่า)

---

## 6. Error ที่เจอบ่อย

| อาการ | สาเหตุ | แก้ |
|---|---|---|
| `EADDRINUSE :::3000` | มี backend ตัวเก่ารันค้างอยู่ | `netstat -ano \| findstr :3000` → `taskkill /PID <เลข> /F` |
| หน้าเว็บขึ้น **502 Bad Gateway** | frontend ไม่ได้รัน | `npm run dev` ใน `subsub-frontend` |
| **ERR_NGROK_3200** (offline) | ngrok ไม่ได้รัน | `ngrok start --all` |
| LINE ขึ้น **400 · developing status** | channel ยังเป็น Developing | LINE Console → SubSub App → Publish (ตอนนี้ Publish แล้ว) |
| หน้าแอปขึ้นแต่ "เซสชันหมดอายุ" / 401 | ปิด bypass แต่ไม่ได้เปิดผ่าน LINE | รันในเครื่องให้ใช้ `DEV_AUTH_BYPASS=true` + `VITE_LIFF_ID` ว่าง |
| ข้อมูลไม่ขึ้นใน DBeaver | DBeaver ไม่ refresh เอง | แท็บ Data → กด F5 |
| `migrate dev` ขึ้น data-loss / required column | DB มีข้อมูลเก่าไม่ตรง schema | ข้อมูลทดสอบ: `npx prisma migrate reset --force --skip-seed` |

---

## 7. โครงสร้าง Backend (`subsub-backend/src`)

| โฟลเดอร์/ไฟล์ | หน้าที่ |
|---|---|
| `common/billing/` | billing engine (กฎรอบบิล/ค้างชำระ/pro-rata) — **ต้องตรงกับ `subsub-frontend/src/shared/billing.ts` เสมอ** |
| `common/billing/mapper.ts` | แปลงแถว Prisma → รูปแบบข้อมูลที่ frontend ใช้ |
| `data/store.service.ts` | อ่าน/เขียน DB ทั้งหมด (service อื่นใช้ผ่านตัวนี้) |
| `data/slip-storage.service.ts` | บันทึกรูปสลิป |
| `auth/` | `POST /api/auth/line`, `GET /api/auth/me` |
| `groups/` | กลุ่ม (โฮสต์) + เข้าร่วมกลุ่ม + `my-groups` |
| `members/` | หน้ากลุ่มของสมาชิก, แจ้งออก/ยกเลิก, โฮสต์เตือน |
| `payments/` | ส่ง/ยกเลิก/อนุมัติ/ปฏิเสธสลิป |
| `subscriptions/` | รายจ่ายส่วนตัว |
| `billing/` | dashboard + งานรายวัน |
| `notifications/`, `line/` | ส่ง LINE push + บันทึก log |

ตาราง endpoint ทั้งหมดอยู่ที่ `subsub-frontend/src/api/http.ts` (frontend = สัญญา, backend ทำตาม)
ตรรกะแต่ละ endpoint พอร์ตมาจาก `subsub-frontend/src/api/local.ts` บรรทัดต่อบรรทัด

---

## 8. กติกาของทีม

- เงินคิดเป็นสตางค์ (integer) · เศษตกเป็นของโฮสต์ · backend คำนวณยอดเอง ห้ามรับยอดจาก frontend
- ชื่อคอลัมน์ DB เป็น snake_case (ใช้ `@map` ใน Prisma)
- **ห้าม commit** `.env`, `.env.local`, `node_modules/`, `uploads/`
- commit ใช้ชื่อทีมเท่านั้น (ไม่มี co-author)
- ทำงานบน branch `my-work` — **ห้าม push ลง `main`**

## 9. ยังไม่ได้ทำ

- LINE webhook (`POST /api/line/webhook`) สำหรับอัปเดต `user.is_following` ตอนบล็อก/เลิกบล็อก OA
- ปุ่มเลื่อนวันใน DevPanel เลื่อนแค่นาฬิกาฝั่ง frontend (backend ใช้วันจริง) — อย่าใช้ตอนต่อ backend
- Deploy ขึ้น cloud (ตอนนี้รันบนเครื่อง + ngrok)
