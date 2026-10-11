# Review Fixes — Round 1 (branch `fix/review-round1`)

ผลตรวจหลังแก้: `tsc -b` ผ่าน · `eslint .` ผ่าน (0 error / 0 warning — เดิมมี error ค้างจาก react-refresh) · `npm test` ผ่าน 54/54 เคส
(เดิม 36 เคส เพิ่มเคส C1/C2/C3/เงินสตางค์/H3) · smoke test ของ `api/local.ts` (สร้างกลุ่ม → ขอเข้า → อนุมัติ → Dashboard → เปลี่ยนวันตัดรอบ → เลื่อนเวลา) ผ่าน
**ยังต้องรันบน Windows เอง:** `npm run build` และ `npm run check:prod` (vite ใช้ native binding ของ Windows)

## โครงสร้างใหม่

```
src/
├─ shared/        แกนกลาง pure TS — ย้ายเป็น packages/shared ได้ทันที
│  ├─ types.ts    (เดิม src/types.ts)
│  ├─ date.ts     (เดิม src/lib/date.ts)
│  ├─ money.ts    ใหม่ — คำนวณเป็นสตางค์
│  ├─ billing.ts  (เดิม src/lib/billing.ts) + ตารางรอบบิลหลายช่วง + ยอด Dashboard
│  └─ index.ts
├─ api/           ชั้นข้อมูล (แทน src/db.ts)
│  ├─ types.ts    สัญญา DataSource (async ทั้งหมด)
│  ├─ local.ts    localStorage (เดิม db.ts)
│  ├─ http.ts     เรียก backend จริง + ตาราง endpoint
│  ├─ client.ts   fetch + แนบ LINE ID token
│  ├─ errors.ts   ApiError + ข้อความไทย
│  ├─ session.ts  ผู้ใช้ที่ล็อกอิน
│  └─ index.ts    เลือก local/http ตาม VITE_API_URL
├─ lib/           clock · liff · store · slip · validate · display · useLoader
├─ ui/            components · icons · memberIcons · hooks · format · index (เดิม src/ui.tsx)
└─ components/    GroupForm · groupFormValues · DatePicker · Fatal
```

## บั๊กวิกฤต

| # | แก้อย่างไร | ไฟล์ |
|---|---|---|
| C1 รายปีนับซ้ำ 12 เท่า | Dashboard คิดจาก "วันที่ถูกเรียกเก็บจริง" (`memberCharges` / `subscriptionCharges`) — รายปีนับเฉพาะเดือนที่ตัดรอบ · เพิ่ม `monthlyAverage` (รายปี ÷ 12) · ป้ายราคาทุกหน้าแสดง บาท/เดือน หรือ บาท/ปี ตามรอบจริง | shared/billing.ts, api/local.ts, ServicesPage, GroupsPage, SubDetailPage, MemberGroup, MemberPay, DetailPage, GroupForm, AddServiceForm, DashboardPage |
| C2 อนุมัติช้าโดนเตะทันที | เพิ่ม `Member.approved_at` ตอนอนุมัติ · รอบที่เริ่มก่อนอนุมัติ นับวันครบกำหนด/เส้นตายเตะจากวันอนุมัติ | shared/types.ts, shared/billing.ts (`memberBillStatus`), api/local.ts (`internal.approvePayment`) |
| C3 เปลี่ยนวันตัดรอบเกิดช่วงฟรี (ทางเลือก A) | ตารางรอบบิลหลายช่วง `_cycle_history` — ตารางเดิมเดินต่อจนถึง anchor ใหม่ รอบสุดท้ายที่ถูกตัดสั้น = รอบเชื่อม คิดเงินตามสัดส่วนวัน · หนี้รอบปัจจุบันไม่หาย · คำนวณแผนแจ้งออกใหม่ · ใช้กับรายการเดี่ยวด้วย (ยอดย้อนหลังไม่หาย) | shared/billing.ts (`rescheduleCycles`, `cycleInfo`, `cycleFraction`), api/local.ts |
| C4 localStorage เต็มแบบเงียบ | **ไม่แก้ตามที่สั่ง** — เตรียมโครงสร้าง: DataSource async, `api/http.ts`, `ApiError` + `errorMessage`, `useGuard` แสดง error ทุก action | api/*, ui/hooks.tsx |

## บั๊กระดับสูง

| # | แก้อย่างไร |
|---|---|
| H1 | `main.tsx` เรียก `initLiff()` → `api.signIn()` ก่อนสร้าง Router · ตัด side effect ตอน import ของ db.ts เดิม (migrate ย้ายไปใน signIn) · production ที่ไม่มี `VITE_LIFF_ID` แสดงหน้า Fatal |
| H2 | `requestLeave(groupId)` / `cancelLeave(groupId)` ไม่รับ userId · action ของโฮสต์ (อนุมัติ/ปฏิเสธ/แจ้งเตือน/แก้ไข/ปิดกลุ่ม) ตรวจว่าเป็นโฮสต์ของกลุ่ม · client แนบ LINE ID token |
| H3 | ยอดสรุปหน้า "บริการ" มาจาก Dashboard ซึ่งไม่นับสมาชิก Pending · `GroupRow.status` เพิ่ม |
| H4 | ไม่แก้ (ผู้ใช้แก้ Use Case เอง) |
| H5 | ลบ `removeMember` และ `LeftReason 'host'` ออกจากโค้ด (migrate ข้อมูลเก่า 'host' → 'left') · ข้อความแก้เล่มอยู่ใน Excel ชีต "H5 แก้เล่ม" |
| H6 | ไม่แก้ (ผู้ใช้แก้ในเล่มเอง) |
| H7 | `useToast` เก็บ timer ใน ref, clear ก่อนตั้งใหม่ + ตอน unmount |
| H8 | `lib/validate.ts` — จำนวนเต็ม/ช่วงค่า/ทศนิยม 2 ตำแหน่ง ทั้งในฟอร์มและใน `api/local.ts` (ฝั่ง "server") |
| H9 | `useGuard` (ใช้ ref กันกดซ้ำใน tick เดียว) ใช้ทุกปุ่มที่บันทึกข้อมูล รวม Edit / AddService / ลบรายการ |

## ระดับกลาง

- เงินคำนวณเป็นสตางค์ (`shared/money.ts`) — เศษตกโฮสต์ ผลรวมเท่าราคาเต็มเสมอ
- `reconcile()` → `runDailyJobs()` (ระบุชัดว่าเป็นงาน cron) + อัปเดต `deposit_status` (HELD → USED / FORFEITED)
- `SlipUploader` revoke object URL · `DatePicker` ใช้ `pointerdown`
- `useLoader` กัน race เมื่อสลับ route และไม่แสดงข้อมูลของ id เก่า
- DetailPage/EditPage ไม่ render UI โฮสต์ให้คนที่ไม่ใช่โฮสต์เห็นก่อน redirect
- `.gitignore` กัน `.env*` (ยกเว้น `.env.example`)
- ลบไฟล์ขยะ: `src/pages/_deprecated/JoinPage.tsx.bak`, `src/assets/hero.png`, `src/assets/react.svg`, `src/assets/vite.svg`, `public/icons.svg`
- ลบ dead code: `DB.deleteSubscription` (ปุ่มลบใช้ end_date), `Payment._archived`, `MemberStatus 'Inactive'`, `_deposit_forfeited`, รองรับ quarter/half ใน `cycleMonths`
- เพิ่มเส้นทาง `*` → `/service`

## ยกระดับคุณภาพ

1. แกนกลาง `src/shared/` พร้อมย้ายเป็น `packages/shared` (ห้าม import React/Vite/DOM)
2. ทุกเมธอดข้อมูลเป็น async ผ่าน `DataSource` — ไม่มีการเรียกข้อมูลระหว่าง render อีก (MemberGroup ใช้ `getMyMembership` คำขอเดียว)
3. TanStack Query: **ติดตั้งไม่ได้ในรอบนี้ (เข้าถึง npm registry ไม่ได้)** → ใช้ `lib/useLoader.ts` ที่ API คล้ายกันแทน
4. Vitest: **ติดตั้งไม่ได้เช่นกัน** → ขยาย `scripts/billing-selftest.ts` (54 เคส) + เพิ่ม `npm test`
5. รวมฟอร์มสร้าง/แก้ไขกลุ่มเป็น `components/GroupForm.tsx`
6. แยก export ที่ไม่ใช่คอมโพเนนต์ออกจากไฟล์ .tsx (eslint react-refresh ผ่านทั้งหมด)

## Migration ข้อมูลเก่าใน localStorage (schema v4 — รันอัตโนมัติครั้งเดียว)

- `Group._billing_cycle` → normalize เป็น monthly/yearly, ลบ `_deposit`
- `Payment._archived` ลบ
- `Member.status 'Inactive'` → 'Active' (ดูการออกจาก left_date) · `_removed_reason 'host'` → 'left'
- `_deposit_forfeited` → `deposit_status = 'FORFEITED'` · สมาชิก Active รายเดือนได้ `deposit_amount` + `HELD`
