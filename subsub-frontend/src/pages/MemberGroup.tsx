/* =====================================================================
   SubSub · กลุ่มที่เข้าร่วม (Member) · pages/MemberGroup.tsx
   ---------------------------------------------------------------------
   หน้ารายละเอียดกลุ่มฝั่งสมาชิก — สถานะทั้งหมดมาจาก api.getMyMembership() (shared/billing.ts)
   ซึ่งเป็นฟังก์ชันเดียวกับที่หน้า Host ใช้ → สองฝั่งเห็นตรงกันเสมอ [B5]
     • pending  : แรกเข้า รอโฮสต์ตรวจสลิป (จองที่นั่งแล้ว) — แก้สลิป/ยกเลิกคำขอได้
     • window   : 3 วันก่อนครบกำหนด → ส่งสลิปรอบใหม่ล่วงหน้าได้          [B3]
     • due      : ถึงกำหนด (D0–D+4) ยังไม่จ่าย → ส่งสลิปได้
     • overdue  : ค้างชำระ (D+5–D+9) → การ์ดนับถอยหลัง + Pop-up ทันที   [B2]
     • settled  : จ่ายรอบนี้แล้ว → ล็อกการส่งซ้ำ เปิดใหม่ 3 วันก่อนรอบหน้า
     • leaving  : แจ้งออกแล้ว ใช้งานได้ถึงบิลรอบหน้า                     [B13]
     • ถูกนำออก : แสดงเหตุผล (ค้างชำระ/โฮสต์นำออก/ครบกำหนดออก)
   ===================================================================== */
import { Suspense, useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, type MyMembershipView } from '../api';
import { priceInfo, dueText, isYearly, shareAt } from '../shared/billing';
import { fmtDateTH, fmtDateTimeTH } from '../shared/date';
import { Icon, MIcon, useToast, useGuard, NavBar, baht, th2, CategoryIcon } from '../ui';
import { validateSlip, compressImage } from '../lib/slip';
import { todayTH } from '../lib/clock';
import { cycleUnit, scheduleChangeText } from '../lib/display';
import { useLoader } from '../lib/useLoader';
import { DevPanels } from '../dev';
import { BankInfoCard, SlipUploader, BottomSheet, ConfirmBody, ResultOverlay, KickCountdown } from './MemberUI';

/* สีพื้นไอคอนหมวดหมู่ (ตามหมวดที่เลือกตอนสร้างกลุ่ม) */
const initial = (name: string) => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  const last = parts[parts.length - 1] || name || '?';
  return last.charAt(0).toUpperCase();
};

/* avatar: ใช้รูปโปรไฟล์ LINE (pic_user) ถ้ามี ไม่มีก็ตัวอักษรกลางวง */
function Avatar({ name, pic }: { name: string; pic?: string }) {
  return <span className="mrow-av">{pic ? <img src={pic} alt={name} /> : initial(name)}</span>;
}

type CardState = 'pending' | 'rejected' | 'joined' | 'due' | 'overdue' | 'leaving';
const STATE_LABEL: Record<CardState, string> = {
  pending: 'รออนุมัติ', rejected: 'ถูกปฏิเสธ', joined: 'เข้าร่วมแล้ว',
  due: 'ยังไม่ชำระ', overdue: 'ค้างชำระ', leaving: 'แจ้งออกแล้ว',
};
const LEFT_REASON: Record<string, string> = {
  overdue: 'ค้างชำระเกิน 10 วัน ระบบจึงนำคุณออกจากกลุ่มอัตโนมัติ',
  left: 'ครบกำหนดตามที่คุณแจ้งประสงค์ออกจากกลุ่ม',
  closed: 'โฮสต์ปิดกลุ่มนี้แล้ว',
  cancelled: 'คุณยกเลิกคำขอเข้าร่วมกลุ่มนี้แล้ว',
};

export default function MemberGroup() {
  const { id: routeId } = useParams();
  const navigate = useNavigate();
  const { show, node: toast } = useToast();
  const { busy, guard } = useGuard(show);

  const [slip, setSlip] = useState<File | null>(null);
  const [uploaderKey, setUploaderKey] = useState(0);
  const [leaveConfirm, setLeaveConfirm] = useState(false);
  const [leaveDone, setLeaveDone] = useState<string | null>(null);
  const [popupDismissed, setPopupDismissed] = useState<string | null>(null);   // gid ที่ปิด pop-up ค้างชำระแล้ว
  const [renewDismissed, setRenewDismissed] = useState<string | null>(null);   // [Y1] gid ที่ปิด pop-up ต่ออายุแล้ว (ยังเห็นการ์ดในหน้า)

  /* โหลดทุกอย่างของหน้านี้ในคำขอเดียว (getMyMembership) — ไม่มีการเรียก DB ระหว่าง render อีก [1.4] */
  const load = useCallback(async (): Promise<{ gid: string; view: MyMembershipView | null }> => {
    let gid = routeId || '';
    if (!gid) gid = (await api.getMemberGroups())[0]?.group_id || '';
    return { gid, view: gid ? await api.getMyMembership(gid) : null };
  }, [routeId]);
  const { data, loading, reload } = useLoader(load);

  if (loading || !data) {
    return <div className="phone"><main className="mscreen"><div className="skel" style={{ height: 160, marginTop: 20 }} /></main></div>;
  }

  const gid = data.gid;
  const view = data.view;
  const g = view?.group ?? null;
  const bill = view?.bill ?? null;
  const ended = view?.ended ?? null;
  if (!g || !gid || !bill) {
    return (
      <div className="phone">
        <header className="topbar">
          <button className="back" onClick={() => navigate('/groups')} aria-label="ย้อนกลับ">{Icon.back}</button>
          <h1>รายละเอียดกลุ่ม</h1>
        </header>
        <main className="mscreen">
          {ended ? (
            <div className="mdue over" style={{ marginTop: 24 }}>
              <div className="mdue-top">{MIcon.alert}<span>คุณไม่ได้เป็นสมาชิกกลุ่มนี้แล้ว</span></div>
              <span className="mdue-sub">
                {LEFT_REASON[ended.reason] ?? 'คุณออกจากกลุ่มแล้ว'} · มีผล {fmtDateTH(ended.date)}
                {ended.depositForfeited ? ' · เงินประกันถูกใช้เป็นค่าบริการรอบที่ค้าง' : ''}
              </span>
            </div>
          ) : (
            <div className="empty" style={{ minHeight: 240 }}><p>ยังไม่พบกลุ่มที่คุณเข้าร่วม</p></div>
          )}
        </main>
        <NavBar current="group" />
        {toast}
      </div>
    );
  }

  const me = api.me();
  const today = todayTH();
  const isPending = bill.phase === 'pending';
  const waiting = bill.slip === 'Waiting';
  const rejected = bill.slip === 'Rejected';
  const isLeaving = !!g.members.find(m => m.user_id === me.user_id)?.leaving;
  const canCancel = view!.canCancelLeave;
  const reminder = view!.reminder;
  const renew = view!.renew;                 // [Y1]
  const renewConfirmed = view!.renewConfirmed;
  const autoLeft = view!.autoLeft;
  const yearly = isYearly(g._billing_cycle);
  const latestSlip = view!.latestSlip;
  const unit = cycleUnit(g._billing_cycle);
  // [B2] เข้าหน้ากลุ่มขณะค้างชำระ → Pop-up เตือนให้จ่ายทันที (จนกว่าจะกดปิด)
  const overduePopup = bill.phase === 'overdue' && popupDismissed !== gid;
  const closePopup = () => setPopupDismissed(gid);

  const cardState: CardState =
    isPending ? (rejected ? 'rejected' : 'pending')
      : bill.phase === 'overdue' ? 'overdue'
        : bill.phase === 'due' ? 'due'
          : isLeaving ? 'leaving' : 'joined';

  const info = priceInfo(g, today);
  const slots = Math.max(1, info.slotsNow);
  const share = info.share;

  /* [S2] โฮสต์แก้กลุ่ม (มีผลรอบถัดไป) — แจ้งในหน้าจนกว่าจะมีผล */
  const newSchedule = scheduleChangeText(g, today, d => fmtDateTH(d));
  const changes: string[] = [];
  if (info.upcoming) {
    const nextShare = shareAt(g, info.upcoming.from);
    changes.push(`ค่าบริการเปลี่ยนเป็น ${baht(info.upcoming.price)} บาท/${unit}`
      + (info.upcoming.slots !== info.slotsNow ? ` (หาร ${info.upcoming.slots} คน)` : '')
      + ` · ส่วนของคุณ ${baht(nextShare)} บาท · มีผลรอบ ${fmtDateTH(info.upcoming.from)}`);
  }
  if (newSchedule) changes.push(newSchedule);

  /* ---------- actions (กันกดซ้ำ + แสดง error ด้วย useGuard) ---------- */
  const submitSlip = () => guard(async () => {
    const v = validateSlip(slip);
    if (!v.ok) { show(v.reason || 'ไฟล์ไม่ถูกต้อง'); return; }
    const blob = slip ? await compressImage(slip) : null;
    if (!blob) { show('อ่านรูปสลิปไม่ได้ กรุณาเลือกรูป JPG/PNG ใหม่'); return; }
    const r = await api.submitMemberSlip(gid, blob);
    setSlip(null); setUploaderKey(k => k + 1);
    await reload();
    show(r === 'ok' ? 'ส่งหลักฐานแล้ว — รอโฮสต์ตรวจสอบ' : 'ตอนนี้ยังส่งสลิปไม่ได้ (ยังไม่ถึงช่วงชำระ หรือมีสลิปรอตรวจอยู่)');
  });
  const cancelSlip = () => guard(async () => {
    await api.cancelSlip(gid);
    setSlip(null); setUploaderKey(k => k + 1);
    await reload();
    show('ยกเลิกการส่งหลักฐานแล้ว — อัปโหลดสลิปใหม่ได้เลย');
  });
  const cancelJoin = () => guard(async () => {
    await api.cancelJoin(gid);
    show('ยกเลิกคำขอเข้ากลุ่มแล้ว — ปล่อยที่นั่งคืนให้กลุ่ม');
    setTimeout(() => navigate('/groups'), 400);
  });
  const doLeave = () => guard(async () => {
    setLeaveConfirm(false);
    const plan = await api.requestLeave(gid);      // [H2] ไม่ส่ง userId — ระบบใช้ผู้ใช้ที่ล็อกอินอยู่
    await reload();
    if (plan) setTimeout(() => setLeaveDone(plan.effective), 200);
  });
  /* [Y1] รายปี: ยืนยันอยู่ต่อ */
  const doRenew = () => guard(async () => {
    const ok = await api.confirmRenew(gid);
    setRenewDismissed(gid);
    await reload();
    show(ok ? 'ยืนยันอยู่ต่อเรียบร้อย — ชำระรอบใหม่ตามปกติเมื่อถึงวันต่ออายุ' : 'หมดช่วงยืนยันต่ออายุแล้ว');
  });
  const renewToLeave = () => { setRenewDismissed(gid); setLeaveConfirm(true); };

  const cancelLeave = () => guard(async () => {
    const r = await api.cancelLeave(gid);
    await reload();
    show(r === 'ok' ? 'ยกเลิกการแจ้งออกแล้ว — คุณยังเป็นสมาชิกกลุ่มตามปกติ'
      : r === 'expired' ? 'เลยกำหนด 7 วันแล้ว ยกเลิกการแจ้งออกไม่ได้'
        : 'ไม่พบการแจ้งออก');
  });
  const scrollToUpload = () => {
    closePopup();
    setTimeout(() => document.getElementById('slip-upload')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  /* ---------- blocks ---------- */
  const uploaderBlock = (
    <div id="slip-upload">
      <div style={{ marginTop: 16 }}><SlipUploader key={uploaderKey} onChange={setSlip} /></div>
      <button className="mbtn green" disabled={!slip || busy} onClick={submitSlip}>
        {MIcon.shield}ยืนยันการส่งหลักฐาน {bill.amount > 0 ? `(${th2(bill.amount)} บาท)` : ''}
      </button>
    </div>
  );

  const waitingBlock = (
    <>
      <div className="verify-slip" style={{ marginTop: 16 }}>
        <span className="verify-badge">UPLOADED SLIP</span>
        <div className="verify-img">
          {latestSlip ? <img src={latestSlip} alt="สลิป" /> : <span className="ph">{MIcon.imgph}สลิปที่อัปโหลด</span>}
        </div>
      </div>
      <button className="mcancel" onClick={cancelSlip} disabled={busy}>{Icon.edit}แก้ไขการส่งหลักฐาน</button>
    </>
  );

  const rejectNote = rejected && bill.payment?._reject_reason ? (
    <div className="mowe">{MIcon.warn}โฮสต์ปฏิเสธสลิปล่าสุด: “{bill.payment._reject_reason}” กรุณาส่งสลิปใหม่</div>
  ) : null;

  /* ข้อความสถานะการชำระ (ใต้ State) */
  const dueCard = (() => {
    if (bill.phase === 'overdue') {
      return <KickCountdown daysLate={bill.daysLate} kickInDays={bill.kickInDays}
        kickDate={bill.kickDate ? fmtDateTH(bill.kickDate, { year: false }) : null} waiting={waiting} />;
    }
    if (bill.daysUntilDue === null) return null;
    const dt = dueText(bill.daysUntilDue);
    return (
      <div className={'mdue flat' + (dt.urgent ? ' urgent' : '')}>
        <div className="mdue-top">{Icon.cal}<span>{dt.text}{bill.dueDate ? ` (${fmtDateTH(bill.dueDate, { year: false })})` : ''}</span></div>
        {bill.phase === 'due' && bill.kickInDays !== null && (
          <span className="mdue-sub">หากเลยกำหนด 5 วันจะเป็น “ค้างชำระ” และครบ 10 วันจะถูกนำออกจากกลุ่ม ({fmtDateTH(bill.kickDate, { year: false })})</span>
        )}
        {bill.phase === 'window' && !waiting && (
          <span className="mdue-sub">ส่งสลิปของรอบใหม่ล่วงหน้าได้แล้ว</span>
        )}
      </div>
    );
  })();

  const payable = bill.phase === 'window' || bill.phase === 'due' || bill.phase === 'overdue';

  return (
    <div className="phone">
      <header className="topbar">
        <button className="back" onClick={() => navigate('/groups')} aria-label="ย้อนกลับ">{Icon.back}</button>
        <h1>รายละเอียดกลุ่ม</h1>
      </header>

      <main className="mscreen">
        {/* หัวการ์ดกลุ่ม: ไอคอนหมวดหมู่ + ราคาเต็ม + ราคาหาร + สถานะ */}
        <div className="mghero">
          <div className="mghero-top">
            <span className="mghero-logo">
              <CategoryIcon category={g.category} />
            </span>
            <div>
              <h2>{g.service_name}</h2>
              <span className={'mgbadge ' + cardState}><i />{STATE_LABEL[cardState]}</span>
            </div>
          </div>
          <div className="mgprice2">
            <div className="col">
              <div className="k">ราคาเต็ม/{unit}</div>
              <div className="full">{baht(info.now)} <span>บาท</span></div>
            </div>
            <div className="col hi">
              <div className="k">ยอดที่คุณต้องจ่าย/{unit} (หาร {slots} คน)</div>
              <div className="v"><b>{baht(share)}</b><span>บาท</span></div>
            </div>
          </div>
        </div>

        {isPending ? (
          /* ================= แรกเข้า (ยังไม่อนุมัติ) ================= */
          <div className="verify">
            {rejected ? (
              <>
                <div style={{ textAlign: 'center' }}>
                  <h2 style={{ fontSize: 20 }}>ส่งหลักฐานของคุณอีกครั้ง</h2>
                  <p className="sub" style={{ marginTop: 4 }}>กรุณาแนบรูปภาพสลิปธนาคารที่เห็นยอดเงินและวันที่ชัดเจน</p>
                </div>
                {rejectNote}
                <BankInfoCard bank_name={g.bank_name} bank_account={g.bank_account} account_holder={g.account_holder} />
                {uploaderBlock}
                <button className="mcancel danger" onClick={cancelJoin} disabled={busy}>{MIcon.logout}ยกเลิกการสมัครเข้ากลุ่ม</button>
              </>
            ) : waiting ? (
              <>
                <h2>รอการอนุมัติจากโฮสต์</h2>
                <p className="sub">โฮสต์กำลังตรวจสอบสลิปของคุณ — ที่นั่งของคุณถูกจองไว้แล้ว</p>
                {waitingBlock}
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center' }}>
                  <h2 style={{ fontSize: 20 }}>ส่งหลักฐานของคุณ</h2>
                  <p className="sub" style={{ marginTop: 4 }}>กรุณาแนบรูปภาพสลิปธนาคารที่เห็นยอดเงินและวันที่ชัดเจน</p>
                </div>
                <BankInfoCard bank_name={g.bank_name} bank_account={g.bank_account} account_holder={g.account_holder} />
                {uploaderBlock}
                <button className="mcancel danger" onClick={cancelJoin} disabled={busy}>{MIcon.logout}ยกเลิกการสมัครเข้ากลุ่ม</button>
              </>
            )}
          </div>
        ) : (
          /* ================= อนุมัติแล้ว (สมาชิก) ================= */
          <>
            {dueCard}

            {/* [Y1] รายปี: ช่วงยืนยันต่ออายุ */}
            {renew && !isLeaving && (
              <div className="mrenew">
                <div className="mrenew-h">{Icon.cal}ต่ออายุรอบปีหน้าไหม?</div>
                <p>รอบบิลรายปีจะต่ออายุวันที่ <b>{fmtDateTH(renew.renewal)}</b> · ยอด <b>{th2(renew.amount)} บาท</b></p>
                <p className="mrenew-note">กรุณาตอบภายใน {fmtDateTH(renew.close)} — ถ้าไม่ตอบ ระบบจะแจ้งออกให้อัตโนมัติ</p>
                <div className="mrenew-actions">
                  <button className="btn primary" disabled={busy} onClick={doRenew}>อยู่ต่อ</button>
                  <button className="btn danger" disabled={busy} onClick={renewToLeave}>แจ้งออก</button>
                </div>
              </div>
            )}
            {renewConfirmed && !isLeaving && (
              <div className="mowe ok">{MIcon.check}ยืนยันอยู่ต่อรอบ {fmtDateTH(renewConfirmed)} แล้ว</div>
            )}

            {changes.length > 0 && (
              <div className="mchange">
                <div className="mchange-h">{Icon.info}โฮสต์แก้ไขรายละเอียดกลุ่ม</div>
                {changes.map(t => <p key={t}>{t}</p>)}
                <p className="mchange-note">รอบปัจจุบันยังจ่ายยอดเดิมตามปกติ</p>
              </div>
            )}

            {reminder && payable && !waiting && (
              <div className="mowe">{Icon.bell}โฮสต์ส่งการแจ้งเตือนให้ชำระเมื่อ {fmtDateTimeTH(reminder)}</div>
            )}

            <div className="msechead">สมาชิก (Members) {g.seatsUsed}/{g.max_slots}</div>
            <div className="mroster">
              {g.members.map(m => {
                // [B4] ใช้สถานะบิลเดียวกับหน้า Host (ไม่เดาจาก payment ล่าสุดอีกแล้ว)
                const ph = m.bill.phase;
                const label = m.role === 'Host' ? 'โฮสต์'
                  : ph === 'overdue' ? 'ค้างชำระ'
                    : ph === 'due' ? 'ยังไม่จ่าย'
                      : ph === 'leaving' || m.leaving ? 'แจ้งออก'
                        : ph === 'window' && m.bill.slip !== 'Waiting' ? 'รอบใหม่'
                          : m.bill.slip === 'Waiting' && ph !== 'settled' ? 'รอตรวจ'
                            : 'จ่ายแล้ว';
                const cls = label === 'ค้างชำระ' ? 'over' : label === 'ยังไม่จ่าย' || label === 'รอบใหม่' ? 'due'
                  : label === 'แจ้งออก' || label === 'รอตรวจ' ? 'waived' : 'paid';
                const isMe = m.user_id === me.user_id;
                return (
                  <div className="mrow" key={m.member_id}>
                    <div className="mrow-l">
                      <Avatar name={m.user.display_name} pic={m.user.pic_user} />
                      <div>
                        <b>{m.user.display_name}{isMe ? ' (คุณ)' : ''}</b>
                        <span className="mrole">{m.role === 'Host' ? 'Host' : isMe ? 'Me' : 'Member'}</span>
                      </div>
                    </div>
                    <span className={'mstatus ' + cls}>{label}</span>
                  </div>
                );
              })}
              {g.requests.length > 0 && (
                <div className="mrow"><span className="mrole">มีผู้ขอเข้ากลุ่มรออนุมัติ {g.requests.length} คน (จองที่นั่งแล้ว)</span></div>
              )}
            </div>

            <BankInfoCard bank_name={g.bank_name} bank_account={g.bank_account} account_holder={g.account_holder} />

            {isLeaving && !payable ? (
              /* ================= แจ้งออกแล้ว ================= */
              <>
                <div className="mdue leave">
                  <div className="mdue-top">{Icon.cal}<span>คุณแจ้งประสงค์ออกจากกลุ่มแล้ว</span></div>
                  <span className="mdue-sub">
                    {autoLeft
                      ? <>คุณไม่ได้ยืนยันต่ออายุในช่วงที่กำหนด ระบบจึงแจ้งออกให้อัตโนมัติ · ใช้งานได้ถึง {fmtDateTH(bill.leaveEffective)} · ถ้าอยากอยู่ต่อ ขอรหัสเชิญใหม่จากโฮสต์</>
                      : yearly
                      ? <>ใช้งานได้จนครบปีที่ชำระแล้ว ({fmtDateTH(bill.leaveEffective)}) · ที่นั่งจะว่างในวันนั้น</>
                      : <>ใช้งานได้ถึงบิลรอบหน้า ({fmtDateTH(bill.leaveEffective)}) · ไม่ต้องชำระรอบสุดท้าย
                        เพราะใช้เงินประกันที่วางไว้ตอนแรกเข้าแทน · ที่นั่งจะว่างในวันนั้น</>}
                  </span>
                </div>
                {canCancel ? (
                  <button className="mcancel" onClick={cancelLeave} disabled={busy}>{Icon.back}ยกเลิกการแจ้งออก — อยู่กลุ่มต่อ</button>
                ) : !autoLeft && (
                  <p className="mdue-sub" style={{ textAlign: 'center', marginTop: 8 }}>
                    {yearly ? 'เลยช่วงที่ยกเลิกการแจ้งออกได้แล้ว' : 'เลยกำหนด 7 วันหลังแจ้งออกแล้ว — ยกเลิกไม่ได้'}
                  </p>
                )}
              </>
            ) : (
              <>
                {bill.phase === 'settled' ? (
                  /* จ่ายรอบนี้แล้ว → ปิดการส่งสลิปซ้ำ เปิดใหม่ 3 วันก่อนรอบหน้า */
                  <div className="mpaidbox">
                    <div className="mpaidbox-row">
                      <span className="mpaidbox-ic">{MIcon.check}</span>
                      <b>ชำระรอบนี้เรียบร้อยแล้ว</b>
                    </div>
                    <span className="mpaidbox-note">
                      ระบบจะเปิดให้ส่งสลิปรอบถัดไปตั้งแต่ 3 วันก่อนวันครบกำหนด{bill.dueDate ? ` (${fmtDateTH(bill.dueDate, { year: false })})` : ''}
                    </span>
                    {latestSlip && (
                      <div className="mpaidbox-slip">
                        <span className="tag">สลิปที่ส่งไปแล้ว</span>
                        <img src={latestSlip} alt="สลิปที่ส่งไปแล้ว" />
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="verify" style={{ paddingTop: 18 }}>
                    <div style={{ textAlign: 'center' }}>
                      <h2 style={{ fontSize: 20 }}>ส่งหลักฐานการชำระเงิน</h2>
                      <p className="sub" style={{ marginTop: 4 }}>
                        {waiting
                          ? 'ส่งสลิปแล้ว — รอโฮสต์ตรวจสอบ'
                          : `ค่าบริการรอบ ${fmtDateTH(bill.target, { year: false })} · ยอด ${th2(bill.amount)} บาท`}
                      </p>
                    </div>
                    {isLeaving && (
                      <div className="mowe">{MIcon.warn}คุณแจ้งออกแล้ว แต่ยังต้องชำระรอบนี้ให้ครบก่อน (รอบถัดไปใช้เงินประกันแทน)</div>
                    )}
                    {rejectNote}
                    {waiting ? waitingBlock : bill.canUpload ? uploaderBlock : null}
                  </div>
                )}

                {!isLeaving && (
                  <button className="mleave" onClick={() => setLeaveConfirm(true)}>
                    แจ้งความประสงค์ออกจากกลุ่ม คลิกที่นี่{MIcon.chevron}
                  </button>
                )}
              </>
            )}
          </>
        )}

        {DevPanels && (
          <Suspense fallback={null}>
            <DevPanels.MemberGroup groupId={gid} show={show} reload={reload} />
          </Suspense>
        )}
      </main>

      {/* ===== ยืนยันการแจ้งออก [B13] ===== */}
      <BottomSheet open={leaveConfirm} onClose={() => setLeaveConfirm(false)}>
        <ConfirmBody
          tone="danger"
          title="ยืนยันการแจ้งออกจากกลุ่ม?"
          message={yearly
            ? 'คุณใช้งานได้จนครบปีที่ชำระแล้ว และจะไม่ถูกเรียกเก็บรอบปีถัดไป แล้วระบบจะนำคุณออกและปล่อยที่นั่งให้อัตโนมัติในวันต่ออายุ — เปลี่ยนใจยกเลิกได้ภายใน 7 วันหลังแจ้ง (ก่อนปิดช่วงยืนยันต่ออายุ)'
            : 'คุณยังต้องชำระรอบบิลปัจจุบันตามปกติ จากนั้นใช้งานต่อได้ถึงบิลรอบหน้าโดยไม่ต้องจ่ายเพิ่ม (ใช้เงินประกันแทน) แล้วระบบจะนำคุณออกและปล่อยที่นั่งให้อัตโนมัติ — เปลี่ยนใจยกเลิกได้ภายใน 7 วันหลังแจ้ง'}
          confirmLabel="แจ้งออกจากกลุ่ม"
          onConfirm={doLeave}
          onCancel={() => setLeaveConfirm(false)}
        />
      </BottomSheet>

      <ResultOverlay
        open={!!leaveDone}
        variant="success"
        title="แจ้งประสงค์ออกจากกลุ่มแล้ว"
        message={yearly
          ? `ระบบแจ้งโฮสต์เรียบร้อยแล้ว คุณใช้งานได้ถึง ${fmtDateTH(leaveDone)} (วันต่ออายุ) และจะไม่ถูกเรียกเก็บรอบปีถัดไป`
          : `ระบบแจ้งโฮสต์เรียบร้อยแล้ว คุณใช้งานได้ถึง ${fmtDateTH(leaveDone)} (บิลรอบหน้า) โดยรอบสุดท้ายใช้เงินประกันแทน`}
        action={{ label: 'รับทราบ', onClick: () => setLeaveDone(null) }}
        onClose={() => setLeaveDone(null)}
      />

      {/* ===== [Y1] Pop-up ต่ออายุรายปี: แสดงทุกครั้งที่เปิดหน้าจนกว่าจะตอบ ===== */}
      {renew && !isLeaving && renewDismissed !== gid && !overduePopup && (
        <div className="veil" onClick={e => { if (e.target === e.currentTarget) setRenewDismissed(gid); }}>
          <div className="modal" style={{ textAlign: 'center' }}>
            <h3>ต่ออายุรอบปีหน้าไหม?</h3>
            <p className="sub">
              กลุ่ม {g.service_name} จะต่ออายุวันที่ {fmtDateTH(renew.renewal)} · ยอด {th2(renew.amount)} บาท
              {'\n'}ตอบภายใน {fmtDateTH(renew.close)} — ถ้าไม่ตอบ ระบบจะแจ้งออกให้อัตโนมัติ
            </p>
            <div className="modal-actions">
              <button className="btn primary" disabled={busy} onClick={doRenew}>อยู่ต่อ</button>
              <button className="btn ghost" disabled={busy} onClick={renewToLeave}>แจ้งออก</button>
            </div>
          </div>
        </div>
      )}

      {/* ===== [B2] Pop-up ค้างชำระ: แสดงทันทีที่เปิดหน้า ===== */}
      <ResultOverlay
        open={overduePopup}
        variant="error"
        title={`ค้างชำระ ${bill.daysLate} วัน`}
        message={waiting
          ? 'คุณส่งสลิปแล้ว กำลังรอโฮสต์ตรวจสอบ'
          : `กรุณาชำระ ${th2(bill.amount)} บาท ภายใน ${bill.kickInDays ?? 0} วัน (ก่อน ${fmtDateTH(bill.kickDate)}) มิฉะนั้นระบบจะนำคุณออกจากกลุ่มอัตโนมัติ และเงินประกันจะถูกใช้เป็นค่าบริการรอบที่ค้าง`}
        action={{ label: waiting ? 'รับทราบ' : 'ชำระเงินตอนนี้', onClick: waiting ? closePopup : scrollToUpload }}
        onClose={closePopup}
      />

      <NavBar current="group" />
      {toast}
    </div>
  );
}
