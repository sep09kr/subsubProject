# src/shared — แกนกลางที่ frontend และ backend ใช้ร่วมกัน

| ไฟล์ | หน้าที่ |
|---|---|
| `types.ts` | ชนิดข้อมูลตาม Data Dictionary v5 |
| `date.ts` | วันที่ตามปฏิทินไทย (Asia/Bangkok) ไม่ขึ้นกับ timezone เครื่อง |
| `money.ts` | คำนวณเงินเป็นสตางค์ (integer) — เศษตกเป็นของโฮสต์ |
| `billing.ts` | กฎรอบบิล / ค้างชำระ / pro-rata / แจ้งออก / ยอด Dashboard (pure functions) |

**กติกา:** ห้าม import React, Vite (`import.meta.env`, `__DEV_TOOLS__`), DOM หรือ `localStorage` ในโฟลเดอร์นี้
และ import ระหว่างไฟล์ต้องใส่นามสกุล `.ts` (ให้ Node รันเทสต์ได้ตรง ๆ)

ตอนทำ monorepo: `git mv src/shared packages/shared/src` แล้วเพิ่ม `package.json` ตามคู่มือข้อ 5
