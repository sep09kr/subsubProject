/* =====================================================================
   SubSub · หน้าแก้ไขข้อมูลกลุ่ม · pages/EditPage.tsx
   ---------------------------------------------------------------------
   ใช้ฟอร์มเดียวกับหน้าสร้าง (components/GroupForm.tsx) — prefill ข้อมูลเดิม
   แก้ได้ทุก field ยกเว้นรหัสเชิญ (invite_code)
   • เฉพาะ Host ของกลุ่ม (คนอื่นเปิด URL ตรง ๆ จะถูกส่งไปหน้า Member) — สิทธิ์จริงบังคับที่ API
   • [B12] ราคา/จำนวนช่องใหม่มีผลรอบบิลถัดไป
   • [C3]  เปลี่ยนวันตัดรอบ → ตารางเดิมเดินต่อจนถึงวันใหม่ + รอบเชื่อม pro-rata
   ===================================================================== */
import { useCallback, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { billingDayOf, isYearly } from '../shared/billing';
import { toSatang } from '../shared/money';
import { Icon, useToast } from '../ui';
import { useLoader } from '../lib/useLoader';
import GroupForm from '../components/GroupForm';
import type { GroupFormValues } from '../components/groupFormValues';

export default function EditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { show, node: toast } = useToast();

  const load = useCallback(() => api.getGroup(id), [id]);
  const { data: g, loading } = useLoader(load);
  const isHost = !!g && g.user_id === api.me().user_id;

  useEffect(() => {
    if (g && !isHost) navigate('/member/group/' + id, { replace: true });
  }, [g, isHost, id, navigate]);

  const skeleton = <div className="phone"><main className="screen"><div className="form"><div className="skel" style={{ height: 120 }} /></div></main></div>;
  if (loading || (g && !isHost)) return skeleton;
  if (!g) {
    return (
      <div className="phone"><main className="screen">
        <div className="empty"><p>ไม่พบกลุ่มนี้ (อาจถูกลบไปแล้ว)</p></div>
      </main></div>
    );
  }

  const yearly = isYearly(g._billing_cycle);
  const initial: GroupFormValues = {
    service_name: g.service_name,
    total_price: String(Number(g.total_price)),
    max_slots: String(g.max_slots),
    billing_day: yearly ? '' : String(billingDayOf(g)),
    billing_date_full: yearly ? g.billing_date : '',
    bank: g.bank_name, account: g.bank_account, holder: g.account_holder,
    cycle: yearly ? 'yearly' : 'monthly',
    category: g.category,
  };

  return (
    <div className="phone">
      <header className="topbar">
        <button className="back" onClick={() => navigate('/group/' + id)} aria-label="ย้อนกลับ">{Icon.back}</button>
        <h1>แก้ไขข้อมูลกลุ่ม</h1>
      </header>

      <main className="screen">
        <GroupForm
          mode="edit"
          initial={initial}
          seatsUsed={g.seatsUsed}
          onSubmit={async input => {
            const updated = await api.updateGroup(id, input);
            if (!updated) { show('ไม่พบกลุ่มนี้ (อาจถูกลบไปแล้ว)'); return; }
            const priceOrSlotsChanged = toSatang(g.total_price) !== toSatang(input.total_price) || g.max_slots !== input.max_slots;
            show(priceOrSlotsChanged
              ? 'บันทึกแล้ว — ราคา/จำนวนช่องใหม่จะมีผลตั้งแต่รอบบิลถัดไป (รอบนี้และย้อนหลังคงเดิม)'
              : 'บันทึกการแก้ไข “' + updated.service_name + '” เรียบร้อย');
            setTimeout(() => navigate('/group/' + id), 900);
          }}
        />
      </main>
      {toast}
    </div>
  );
}
