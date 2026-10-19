/* =====================================================================
   SubSub · จุดเริ่มต้นแอป + Router · main.tsx
   ---------------------------------------------------------------------
   ลำดับเริ่มแอป [H1]:
     1) initLiff()  — liff.init() + login (ถ้าตั้ง VITE_LIFF_ID) และจัดการ liff.state (deep link)
     2) api.signIn() — ผูกโปรไฟล์ LINE เป็นผู้ใช้ของระบบ (backend verify ID token)
     3) สร้าง Router หลังจากนั้น → Router อ่าน URL ที่ LIFF redirect มาแล้วเสมอ
   ไม่ตั้ง VITE_LIFF_ID:
     • dev / staging ที่เปิด VITE_DEV_TOOLS → ใช้ผู้ใช้จำลอง (DEV_PROFILE)
     • production → แสดงหน้าข้อผิดพลาด (ห้ามรันจริงโดยไม่มี LIFF)
   ===================================================================== */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider, Navigate } from 'react-router-dom';

import './App.css';
import GroupsPage from './pages/GroupsPage';
import CreatePage from './pages/CreatePage';
import DetailPage from './pages/DetailPage';
import EditPage from './pages/EditPage';
import DashboardPage from './pages/DashboardPage';
import ServicesPage from './pages/ServicesPage';
import GuidePage from './pages/GuidePage';
import SubDetailPage from './pages/SubDetailPage';
import MemberJoin from './pages/MemberJoin';
import MemberPay from './pages/MemberPay';
import MemberGroup from './pages/MemberGroup';
import { api, API_URL, DEV_PROFILE, errorMessage } from './api';
import { syncServerClock } from './lib/clock';
import { initLiff, LIFF_ID } from './lib/liff';
import Fatal from './components/Fatal';

const root = createRoot(document.getElementById('root')!);

function makeRouter() {
  return createBrowserRouter([
    { path: '/', element: <Navigate to="/service" replace /> },
    { path: '/service', element: <ServicesPage /> },
    { path: '/howto', element: <Navigate to="/guide" replace /> }, // หน้าเดิมถูกลบ → ใช้คู่มือแทน
    { path: '/guide', element: <GuidePage /> }, // เปิดจาก Rich Menu "วิธีการใช้งาน"
    { path: '/sub/:id', element: <SubDetailPage /> },
    { path: '/groups', element: <GroupsPage /> },
    { path: '/join', element: <MemberJoin /> },
    { path: '/member/pay', element: <MemberPay /> },
    { path: '/member/group', element: <MemberGroup /> },
    { path: '/member/group/:id', element: <MemberGroup /> },
    { path: '/create', element: <CreatePage /> },
    { path: '/group/:id', element: <DetailPage /> },
    { path: '/group/:id/edit', element: <EditPage /> },
    { path: '/dashboard', element: <DashboardPage /> },
    { path: '*', element: <Navigate to="/service" replace /> },
  ]);
}

async function bootstrap() {
  root.render(<div className="phone"><main className="screen"><div className="wrap"><div className="skel" style={{ height: 140, marginTop: 20 }} /></div></main></div>);
  try {
    const profile = await initLiff();
    if (!profile && !__DEV_TOOLS__) {
      root.render(<Fatal message="ยังไม่ได้ตั้งค่า LIFF (VITE_LIFF_ID) — กรุณาเปิดแอปผ่าน LINE" />);
      return;
    }
    if (API_URL) await syncServerClock(API_URL);   // [T1] วันจำลองจาก backend (ถ้าตั้งไว้)
    await api.signIn(profile ?? DEV_PROFILE);
    root.render(
      <StrictMode>
        <RouterProvider router={makeRouter()} />
      </StrictMode>,
    );
  } catch (e) {
    console.error('[bootstrap]', e);
    root.render(<Fatal message={LIFF_ID ? 'เชื่อมต่อ LINE ไม่สำเร็จ — ' + errorMessage(e) : errorMessage(e)} />);
  }
}

void bootstrap();
