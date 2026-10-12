# SubSub — Frontend (Host + Member, merged)

LINE LIFF frontend for **SubSub**, a subscription cost-sharing app. This is the
**merged** codebase: the team's Host repo (`subsub-frontend`, TypeScript + React
+ its own CSS design system) with the **Member "Services" experience merged in**,
so Host and Member share one stack, one design system, and one data layer.

## Stack

- React 19 + react-router-dom 7 (SPA via `createBrowserRouter`)
- TypeScript (`tsc -b` on build)
- Vite 8
- recharts (dashboard charts)
- `@line/liff` (เปิดใช้จริงใน `src/lib/liff.ts` เมื่อกำหนด `VITE_LIFF_ID`)
- Plain-CSS design system in `src/App.css` (design tokens in `:root`)

## Run

```bash
npm install
npm run dev      # start dev server
npm run build    # tsc -b && vite build
npm test         # self-test กฎรอบบิล/เงิน (src/shared) — Node 22.6+
npm run check:prod   # build แล้วตรวจว่าไม่มีโค้ดทดสอบหลุดไป production
```

## โครงสร้างโค้ด (หลังรอบแก้ review-round1)

| โฟลเดอร์ | หน้าที่ |
| --- | --- |
| `src/shared/` | แกนกลาง pure TS (types / date / money / billing) — ใช้ร่วมกับ backend ได้ทันที |
| `src/api/` | ชั้นข้อมูล: `types.ts` (สัญญา DataSource) · `local.ts` (localStorage) · `http.ts` (backend จริง) · `index.ts` (เลือกตาม `VITE_API_URL`) |
| `src/lib/` | ของฝั่งเบราว์เซอร์: clock (นาฬิกา dev), liff, store, slip, validate, display, useLoader |
| `src/ui/` | คอมโพเนนต์/ไอคอน/hooks/ฟอร์แมต ที่ใช้ร่วมกัน (`import … from '../ui'`) |
| `src/components/` | GroupForm (ฟอร์มสร้าง/แก้ไขกลุ่ม), DatePicker, Fatal |
| `src/pages/` | หน้าจอทั้งหมด |
| `src/dev/` | เครื่องมือทดสอบ (เฉพาะ dev — ไม่เข้า production) |

ตัวแปรสภาพแวดล้อม: ดู `.env.example` (`VITE_LIFF_ID`, `VITE_API_URL`, `VITE_DEV_TOOLS`)

## Routes (`src/main.tsx`)

| path | page | role |
| --- | --- | --- |
| `/` | → redirect to `/service` | — |
| `/service` | **ServicesPage** (บริการ) — spending summary, category filter, active subscriptions (group + solo), add new service | Member/all |
| `/join` | **MemberJoin** — enter invite code to join a host's group | Member |
| `/member/pay` | **MemberPay** — pro-rata + deposit, upload first slip | Member |
| `/member/group/:id` | **MemberGroup** — status / pay / leave | Member |
| `/groups` | **GroupsPage** — HOST/MEMBER tabbed list + FAB | both |
| `/create` | **CreatePage** — host creates a group/service | Host |
| `/group/:id` | **DetailPage** — group detail, approve/reject payments, remind members (โฮสต์ไม่มีสิทธิ์นำสมาชิกออก) | Host |
| `/group/:id/edit` | **EditPage** — edit group | Host |
| `/dashboard` | **DashboardPage** (ภาพรวม) — charts | all |

## What was added in the merge (by role: Member "Services")

- **`src/pages/ServicesPage.tsx`** — the บริการ tab (was missing). Reuses the
  Host design system (`.dash-hero`, `.gcard`, `.chip`, `.fab`, `NavBar`) and pulls
  from the shared `db.ts` (`getMyGroups` + `getMySubscriptions` + `getDashboard`),
  so it shows **both** group subscriptions and solo (personal) subscriptions in one list.
- **`src/pages/AddServiceForm.tsx`** — the "+ เพิ่มบริการใหม่" flow, built to
  **mirror the Host `CreatePage`** (same `.form`/`.field`/`.chips`/toggle + confirm
  modal + validation), saving a solo `Subscription` via `DB.addSubscription`.
- **`src/pages/JoinPage.tsx`** — member enters an invite code → `DB.joinByCode`
  adds the current user as a `Pending` member (the Host then approves in DetailPage).
  This is the concrete Host↔Member handoff.
- **`src/db.ts`** — added `joinByCode(code)` (find group by `invite_code`, add me as
  Pending + create a waiting payment). Everything else in `db.ts`/`types.ts` is shared.
- **`src/ui.tsx`** — wired the "บริการ" nav button to `/service` and added a `people` icon.
- **`src/App.css`** — appended `.filterbar`, `.sechead2`, `.ktag`, `.addsvc` (Services-page bits only).
- **Fix:** `main.tsx` now imports `./App.css` (matched the real filename — the old
  lowercase `./app.css` breaks case-sensitive Linux builds e.g. Vercel).

## Data model

`src/shared/types.ts` ตรงกับ Data Dictionary v5 (User / Group / Group_Pricing / Group_Member /
Billing_Cycle / Payment / Subscription / Notification). หน้าเว็บเรียกข้อมูลผ่าน `api` (`src/api/index.ts`)
ซึ่งเป็น `DataSource` แบบ async ทั้งหมด — ตั้ง `VITE_API_URL` เมื่อ backend พร้อม ไม่ต้องแก้หน้าใด
ตาราง endpoint ที่ backend ต้องทำอยู่ใน `src/api/http.ts`
