/* =====================================================================
   SubSub · รายละเอียดรายจ่ายส่วนตัว (เดี่ยว) · pages/SubDetailPage.tsx
   ---------------------------------------------------------------------
   เปิดจากการแตะการ์ด "เดี่ยว" ในหน้าบริการ (interaction เดียวกับการ์ดกลุ่ม)
   ปุ่ม แก้ไข / ลบ ย้ายมาอยู่ในหน้านี้
   ===================================================================== */
import { useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { billingDayOf, isYearly, soloPayStatus } from '../shared/billing';
import { fmtDateTH } from '../shared/date';
import { todayTH } from '../lib/clock';
import { CATEGORY_LABEL, cycleUnit, soloBadge } from '../lib/display';
import { useLoader } from '../lib/useLoader';
import { Icon, NavBar, useToast, useGuard, CategoryIcon, baht2 } from '../ui';
import AddServiceForm from './AddServiceForm';

/* [B6] แสดงวันที่ตามเวลาไทย + วันครบกำหนดถัดไป */
const thDate = (iso: string) => fmtDateTH(iso);

export default function SubDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { show, node: toast } = useToast();

  const { busy, guard } = useGuard(show);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [confirmUndo, setConfirmUndo] = useState(false);

  const load = useCallback(() => api.getSubscription(id), [id]);
  const { data: sub, loading, reload } = useLoader(load);

  const doDelete = () => guard(async () => {
    if (!sub) return;
    const name = sub.service_name;
    await api.endSubscription(sub.sub_id);   // [#11] ลบ = ซ่อน (ใส่ end_date) ยังนับย้อนหลังใน Dashboard
    setConfirmDel(false);
    show('ลบ “' + name + '” แล้ว');
    setTimeout(() => navigate('/service'), 700);
  });

  /* [S1] จ่ายแล้ว / ยกเลิกการจ่ายรอบนี้ */
  const doPaid = () => guard(async () => {
    if (!sub) return;
    await api.markSubscriptionPaid(sub.sub_id);
    await reload();
    show('บันทึกการจ่ายแล้ว');
  });
  const doUndo = () => guard(async () => {
    if (!sub) return;
    await api.unmarkSubscriptionPaid(sub.sub_id);
    setConfirmUndo(false);
    await reload();
    show('ยกเลิกการจ่ายรอบนี้แล้ว');
  });

  if (loading) {
    return (
      <div className="phone">
        <header className="topbar"><button className="back" onClick={() => navigate('/service')}>{Icon.back}</button><h1>รายละเอียด</h1></header>
        <main className="screen"><div className="wrap"><div className="skel" style={{ height: 150 }} /></div></main>
      </div>
    );
  }
  if (!sub) {
    return (
      <div className="phone">
        <header className="topbar"><button className="back" onClick={() => navigate('/service')}>{Icon.back}</button><h1>รายละเอียด</h1></header>
        <main className="screen"><div className="empty"><p>ไม่พบรายการนี้ (อาจถูกลบไปแล้ว)</p></div></main>
        <NavBar current="service" />
      </div>
    );
  }

  const pay = soloPayStatus(sub, todayTH());
  const badge = soloBadge(pay);

  return (
    <div className="phone">
      <header className="topbar">
        <button className="back" onClick={() => navigate('/service')} aria-label="ย้อนกลับ">{Icon.back}</button>
        <h1>รายละเอียดบริการ</h1>
      </header>

      <main className="screen">
        <div className="wrap">
          {/* hero */}
          <div className="hero" style={{ background: '#fff', border: '1.5px solid var(--green-line)', borderRadius: 16, padding: 20 }}>
            <div className="hero-top">
              <div className={'logo cat-' + sub.category}><CategoryIcon category={sub.category} /></div>
              <div>
                <div className="hero-name">{sub.service_name}</div>
                <div className="status">
                  <span className="ktag solo" style={{ marginTop: 0 }}>{Icon.person}เดี่ยว</span>
                  <span className="badge" style={{ marginLeft: 6 }}>{CATEGORY_LABEL[sub.category]}</span>
                </div>
              </div>
            </div>
            <div className="hero-bot">
              <div>
                <div className="label">ยอดที่ต้องจ่าย (ชำระเอง)</div>
                <div className="price"><b>{baht2(sub.price)}</b><i>บาท / {cycleUnit(sub._billing_cycle)}</i></div>
              </div>
            </div>
          </div>

          {/* info card */}
          <div className="dash-card" style={{ marginTop: 20 }}>
            <div className="dash-card-title">ข้อมูลรายการ</div>
            <div className="due"><span>หมวดหมู่</span><b>{CATEGORY_LABEL[sub.category]}</b></div>
            <div className="due"><span>รอบบิล</span><b>{isYearly(sub._billing_cycle) ? 'รายปี' : `รายเดือน · ทุกวันที่ ${billingDayOf(sub)}`}</b></div>
            {pay.state === 'unpaid'
              ? <div className="due"><span>ค้างตั้งแต่</span><b>{thDate(pay.since)}</b></div>
              : <div className="due"><span>ครบกำหนดถัดไป</span><b>{thDate(pay.due)}</b></div>}
            <div className="due" style={{ marginBottom: 0 }}><span>สถานะ</span>
              {badge ? <span className={'statechip ' + badge.cls}>{badge.text}</span> : <b>ยังไม่ถึงรอบแรก</b>}
            </div>
          </div>

          {/* [S1] จ่ายเงินแล้ว */}
          {pay.state === 'unpaid' && (
            <button className="btn primary" style={{ marginTop: 16 }} disabled={busy} onClick={doPaid}>จ่ายเงินแล้ว</button>
          )}
          {pay.state === 'paid' && (
            <button className="link-undo" disabled={busy} onClick={() => setConfirmUndo(true)}>กดผิด? ยกเลิกการจ่ายรอบนี้</button>
          )}

          {/* actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 22 }}>
            <button className="btn primary" onClick={() => setEditing(true)}>{Icon.edit}แก้ไขรายการ</button>
            <button className="btn danger" onClick={() => setConfirmDel(true)}>{Icon.trash}ลบรายการ</button>
          </div>
        </div>
      </main>

      <NavBar current="service" />
      {toast}

      {/* แก้ไข — ใช้ฟอร์มเดียวกับตอนเพิ่ม (prefill) */}
      {editing && (
        <AddServiceForm
          editing={sub}
          onClose={() => setEditing(false)}
          onSaved={async (name) => { setEditing(false); await reload(); show('บันทึกการแก้ไข “' + name + '” เรียบร้อย'); }}
        />
      )}

      {/* [S1] ยืนยันยกเลิกการจ่าย */}
      {confirmUndo && (
        <div className="veil" onClick={e => { if (e.target === e.currentTarget) setConfirmUndo(false); }}>
          <div className="modal" style={{ textAlign: 'center' }}>
            <h3>ยกเลิกการจ่ายรอบนี้?</h3>
            <p className="sub">“{sub.service_name}” จะกลับเป็นสถานะยังไม่จ่าย</p>
            <div className="modal-actions">
              <button className="btn solid-danger" disabled={busy} onClick={doUndo}>ยกเลิกการจ่าย</button>
              <button className="btn ghost" onClick={() => setConfirmUndo(false)}>ไม่ใช่</button>
            </div>
          </div>
        </div>
      )}

      {/* ยืนยันการลบ */}
      {confirmDel && (
        <div className="veil" onClick={e => { if (e.target === e.currentTarget) setConfirmDel(false); }}>
          <div className="modal" style={{ textAlign: 'center' }}>
            <h3>ลบรายการนี้?</h3>
            <p className="sub">“{sub.service_name}” จะถูกลบออกจากรายการของคุณ</p>
            <div className="modal-actions">
              <button className="btn solid-danger" disabled={busy} onClick={doDelete}>ลบรายการ</button>
              <button className="btn ghost" onClick={() => setConfirmDel(false)}>ยกเลิก</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
