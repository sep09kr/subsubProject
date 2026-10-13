/* =====================================================================
   SubSub · หน้า "วิธีการใช้งาน SUBSUB!" · pages/GuidePage.tsx
   ---------------------------------------------------------------------
   ดีไซน์: Figma 278:5329 (subhub) — แถบสลับเหลือง/เขียว + ภาพหน้าจอแอป
   เปิดจากปุ่ม "วิธีการใช้งาน" ใน Rich Menu ของ LINE OA
     → ตั้ง action ของปุ่มเป็น URI: https://liff.line.me/<VITE_LIFF_ID>/guide
       (liff.init ใน lib/liff.ts แปลง liff.state แล้ว Router จะมาที่ /guide เอง)
   รูปภาพ: วางไฟล์ที่ export จาก Figma ไว้ใน public/guide/ (ดู GUIDE_IMG ด้านล่าง)
   ===================================================================== */
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '../ui';
import { closeLiffWindow } from '../lib/liff';
import logoUrl from '../assets/logo.png';

/** รูปประกอบแต่ละขั้น — ชื่อไฟล์ใน public/guide/ ↔ node ใน Figma */
const GUIDE_IMG = {
  addFriend: { src: '/guide/01-add-friend.png', node: '152:5979', w: 155, h: 155 },
  richMenu: { src: '/guide/02-rich-menu.png', node: '152:5986', w: 159, h: 251 },
  personal: { src: '/guide/03-personal.png', node: '560:2147', w: 150, h: 294 },
  host: { src: '/guide/04-host.png', node: '560:2150', w: 150, h: 292 },
  member: { src: '/guide/05-member.png', node: '561:2163', w: 139, h: 292 },
  dashboard: { src: '/guide/06-dashboard.png', node: '560:2156', w: 150, h: 292 },
} as const;

type ImgKey = keyof typeof GUIDE_IMG;

/** รูปขนาดตายตัวตามดีไซน์ · ถ้ายังไม่มีไฟล์ จะแสดงกรอบว่างขนาดเท่าเดิม (เลย์เอาต์ไม่เพี้ยน) */
function GuideImg({ k, radius = 7 }: { k: ImgKey; radius?: number }) {
  const img = GUIDE_IMG[k];
  const [missing, setMissing] = useState(false);
  const style = { width: img.w, height: img.h, borderRadius: radius };
  if (missing) return <div className="gd-img gd-img-missing" style={style} title={`Figma ${img.node}`} />;
  return <img className="gd-img" style={style} src={img.src} alt="" onError={() => setMissing(true)} />;
}

export default function GuidePage() {
  const navigate = useNavigate();
  const location = useLocation();

  // เข้ามาจากหน้าอื่นในแอป → ย้อนกลับปกติ
  // เปิดตรงจาก Rich Menu (ไม่มีประวัติ) → ปิดหน้าต่าง LIFF กลับไปแชท / นอก LINE ไปหน้าบริการ
  const goBack = () => {
    if (location.key !== 'default') navigate(-1);
    else if (!closeLiffWindow()) navigate('/service', { replace: true });
  };

  return (
    <div className="phone">
      <main className="screen gd">
        <header className="gd-hero">
          <button className="back gd-back" onClick={goBack} aria-label="ย้อนกลับ">{Icon.back}</button>
          <img className="gd-logo" src={logoUrl} alt="SUBSUB!" />
          <h1 className="gd-title">วิธีการใช้งาน <span>SUBSUB!</span></h1>
        </header>

        {/* 1 · เพิ่มเพื่อน LINE OA */}
        <section className="gd-sec y gd-s1">
          <p>เพิ่มเพื่อนผ่าน LINE Official Account ของ SUBSUB!</p>
          <GuideImg k="addFriend" radius={5} />
        </section>

        {/* 2 · Rich Menu 4 ฟังก์ชัน */}
        <section className="gd-sec g gd-row gd-s2">
          <GuideImg k="richMenu" radius={0} />
          <p>จะพบกับเมนูหลัก 4 ฟังก์ชัน ได้แก่ จัดการ SUB! ส่วนตัว, จัดการ SUB! กลุ่ม, แดชบอร์ด! และ วิธีการใช้งาน</p>
        </section>

        {/* 3 · จัดการ SUB! ส่วนตัว */}
        <section className="gd-sec y gd-s3">
          <GuideImg k="personal" radius={14} />
          <p>เมนู จัดการ SUB! ส่วนตัวสำหรับเพิ่มบริการที่คุณจ่ายเอง ทั้ง Netflix, Spotify และ iCloud ที่จ่ายคนเดียว เพิ่มไว้ตรงนี้ได้เลย เลือกหรือพิมพ์ชื่อบริการ ใส่ราคา บอกว่าตัดรอบวันไหน แอปจะช่วยนับให้ทุกเดือน ไม่ต้องจำเอง</p>
        </section>

        {/* 4 · ระบบหารกลุ่ม (Host) */}
        <section className="gd-sec g gd-s4">
          <h2>ระบบหารกลุ่ม - สำหรับหัวหน้ากลุ่ม (Host)</h2>
          <GuideImg k="host" />
          <p>
            ใส่ชื่อบริการ ราคา จำนวนคน และบัญชีที่จะรับเงิน แล้วจะได้รหัสเชิญไปส่งให้เพื่อนในแชท<br />
            เพื่อนโอนแล้วก็กดดูสลิปแล้วอนุมัติได้เลย ใครยังไม่จ่ายก็กดเตือนได้ ระบบจะส่งข้อความหาเพื่อนทาง LINE ให้
          </p>
        </section>

        {/* 5 · ระบบหารกลุ่ม (Member) */}
        <section className="gd-sec y gd-s5">
          <h2>ระบบหารกลุ่ม - สำหรับผู้เข้าร่วม (Joiner/Member)</h2>
          <GuideImg k="member" />
          <p className="sm">
            ใส่รหัสเชิญที่ได้มา ระบบจะคิดยอดแรกเข้าให้ตามวันที่ใช้จริง (รวมเงินประกันอีก 1 รอบ) โอนแล้วแนบสลิป รอโฮสต์กดยืนยันก็เรียบร้อย<br />
            รอบต่อไปส่งสลิปล่วงหน้าได้ 3 วัน อย่าลืมจ่ายนะ ค้างเกิน 10 วันระบบจะเอาออกจากกลุ่มอัตโนมัติ<br />
            อยากออกเมื่อไหร่ก็กดแจ้งออกได้เอง มีผลตอนจบรอบ ถ้าเปลี่ยนใจยกเลิกได้ภายใน 7 วัน
          </p>
        </section>

        {/* 6 · Dashboard */}
        <section className="gd-sec g gd-row gd-s6">
          <GuideImg k="dashboard" />
          <p className="md">Dashboard<br />ดูว่าเดือนนี้จ่ายไปเท่าไหร่เทียบกับเดือนก่อน และดูกราฟว่าหมดไปกับหมวดไหนเยอะสุด</p>
        </section>
      </main>
    </div>
  );
}
