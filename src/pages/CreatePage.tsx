/* =====================================================================
   SubSub · หน้าสร้างกลุ่มใหม่ · pages/CreatePage.tsx
   ฟอร์ม + validation อยู่ใน components/GroupForm.tsx (ใช้ร่วมกับหน้าแก้ไข)
   [B7] ส่ง "วันที่ที่เลือก" (billing_day) ให้ระบบคำนวณวันเริ่มรอบแรกจากวันที่สร้างกลุ่มเอง
   ===================================================================== */
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { fmtDateTH } from '../shared/date';
import { Icon, useToast } from '../ui';
import GroupForm from '../components/GroupForm';
import { EMPTY_GROUP_FORM } from '../components/groupFormValues';

export default function CreatePage() {
  const navigate = useNavigate();
  const { show, node: toast } = useToast();

  return (
    <div className="phone">
      <header className="topbar">
        <button className="back" onClick={() => navigate('/groups')} aria-label="ย้อนกลับ">{Icon.back}</button>
        <h1>สร้างกลุ่มใหม่</h1>
      </header>

      <main className="screen">
        <GroupForm
          mode="create"
          initial={EMPTY_GROUP_FORM}
          onSubmit={async input => {
            const created = await api.createGroup(input);
            show('สร้างกลุ่ม “' + created.service_name + '” เรียบร้อย · รอบบิลแรก ' + fmtDateTH(created.billing_date));
            setTimeout(() => navigate('/groups'), 900);
          }}
        />
      </main>
      {toast}
    </div>
  );
}
