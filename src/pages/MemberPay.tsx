/* =====================================================================
   SubSub · ชำระเงินเข้ากลุ่ม (Member) · pages/MemberPay.tsx
   ---------------------------------------------------------------------
   หน้า "รายละเอียดกลุ่ม" ก่อนเข้าร่วม — ยอดที่ต้องชำระ (หารต่อหัว + เงินประกัน)
   + บัญชีธนาคาร + อัปโหลดสลิป แล้วแสดงผล "ฝังในหน้า" (ไม่ใช่ pop-up)
     • สำเร็จ  → ส่งคำขอเข้ากลุ่ม (สถานะรอโฮสต์อนุมัติ + จองที่นั่งทันที [B9]) + การ์ดโผล่แท็บ MEMBER
     • ไม่สำเร็จ → ไฟล์ไม่รองรับ/เกินขนาด/อ่านรูปไม่ได้ หรือกลุ่มเต็มระหว่างกรอก
   [B1] บัญชีรับเงินมาจาก bank_name/bank_account/account_holder ของกลุ่มนี้
   [B11] ตัด ?result=fail และกลุ่มสาธิตอัตโนมัติออก (จำลองโฮสต์ปฏิเสธ → ใช้ DevPanel)
   ===================================================================== */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Icon, MIcon, th2, useToast, useGuard } from '../ui';
import { validateSlip, compressImage } from '../lib/slip';
import { api } from '../api';
import { fmtDateTH } from '../shared/date';
import { isYearly } from '../shared/billing';
import { cycleUnit } from '../lib/display';
import { useLoader } from '../lib/useLoader';
import { BankInfoCard, SlipUploader, BottomSheet, InlineResult } from './MemberUI';

type Phase = 'form' | 'success' | 'fail';

export default function MemberPay() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const gid = params.get('gid') ?? '';
  const { show, node: toast } = useToast();
  const { busy, guard } = useGuard(show);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [slip, setSlip] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>('form');
  const [failMsg, setFailMsg] = useState('');

  /* หา group + ยอดแรกเข้า จาก gid */
  const load = useCallback(async () => {
    if (!gid) return { status: 'notfound' as const, group: null, quote: null };
    const [status, group, quote] = await Promise.all([api.memberJoinStatus(gid), api.getGroupPreview(gid), api.memberQuote(gid)]);
    return { status, group, quote };
  }, [gid]);
  const { data } = useLoader(load);
  const group = data?.group ?? null;
  const quote = data?.quote ?? null;

  /* ไม่มี gid / ไม่พบกลุ่ม → กลับไปหน้ากรอกรหัส · เป็นสมาชิกอยู่แล้ว → หน้ากลุ่ม */
  useEffect(() => {
    if (!data) return;
    if (data.status === 'already') navigate('/member/group/' + gid, { replace: true });
    else if (!data.group) navigate('/join', { replace: true });
  }, [data, gid, navigate]);

  const fail = (msg: string) => { setFailMsg(msg); setTimeout(() => setPhase('fail'), 200); };

  const confirmSend = () => guard(async () => {
    if (!group) return;
    setSheetOpen(false);
    const v = validateSlip(slip);
    if (!v.ok) { fail(v.reason || 'ไฟล์ที่แนบไม่ถูกต้อง'); return; }
    const blob = slip ? await compressImage(slip) : null;
    if (!blob) { fail('อ่านรูปสลิปไม่ได้ กรุณาเลือกรูป JPG/PNG ใหม่อีกครั้ง'); return; }
    const r = await api.joinGroupWithSlip(group.group_id, blob);   // บันทึกคำขอ + สลิป (จองที่นั่ง)
    if (r === 'full') { fail('ขออภัย ระหว่างที่คุณกรอกข้อมูล ที่นั่งในกลุ่มเต็มแล้ว'); return; }
    if (r === 'already') { navigate('/member/group/' + group.group_id); return; }
    if (r !== 'ok') { fail('ส่งคำขอไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'); return; }
    setTimeout(() => setPhase('success'), 200);
  });

  const retryUpload = () => { setSlip(null); setPhase('form'); setSheetOpen(true); };


  return (
    <div className="phone">
      <header className="topbar">
        <button className="back" onClick={() => navigate('/join')} aria-label="ย้อนกลับ">{Icon.back}</button>
        <h1>รายละเอียดกลุ่ม</h1>
      </header>

      <main className="mscreen">
        {/* บันทึกย่อ */}
        <div className="msummary">{MIcon.info}<p>กรุณาชำระเงินเพื่อเริ่มใช้งานกลุ่ม และ ระบบคำนวณยอดหารให้อัตโนมัติ</p></div>

        {/* ยอดรวมที่ต้องชำระ */}
        <div className="duecard">
          <div className="duecard-l">TOTAL AMOUNT DUE</div>
          <div className="duecard-a">{th2(quote ? quote.totalDue : 0)}<span>บาท</span></div>
        </div>

        {/* สรุปยอดคำนวณ */}
        <div className="brkcard">
          <h3>สรุปยอดคำนวณ</h3>
          <div className="brkrows">
            <div className="brkrow">
              <div>
                <div className="bl">ค่าบริการรอบแรก{quote?.prorated ? ' (ตามสัดส่วนวัน)' : ' (หารต่อหัว)'}</div>
                <div className="bc">
                  {quote?.prorated
                    ? `ราคาเต็ม ${th2(quote.fullPrice)} ÷ ${quote.slots} คน = ${th2(quote.share)}/${cycleUnit(group?._billing_cycle)} · ใช้จริง ${quote.usedDays}/${quote.daysInCycle} วัน`
                    : `ราคาเต็ม ${th2(quote ? quote.fullPrice : 0)} ÷ ${quote ? quote.slots : 0} คน (ต่อ${cycleUnit(group?._billing_cycle)})`}
                </div>
              </div>
              <div className="bv">{th2(quote ? quote.firstAmount : 0)} บาท</div>
            </div>
            {quote && quote.deposit > 0 && (<>
            <div className="brkdiv" />
            <div className="brkrow" style={{ alignItems: 'center' }}>
              <div className="bl">เงินประกัน (Security Deposit)</div>
              <div className="bv">{th2(quote.deposit)} บาท</div>
            </div>
            </>)}
          </div>
        </div>

        {quote && group && isYearly(group._billing_cycle) && (
          <p className="mnote" style={{ marginTop: 10 }}>กลุ่มรายปีไม่เก็บเงินประกัน</p>
        )}
        {quote && (
          <p className="mnote" style={{ marginTop: 10 }}>
            รอบบิลเต็มรอบแรกของคุณเริ่ม {fmtDateTH(quote.nextDue)} — ระบบจะเปิดให้ส่งสลิปล่วงหน้า 3 วันก่อนวันนั้น
          </p>
        )}

        {/* บัญชีธนาคารของโฮสต์กลุ่มนี้ [B1] */}
        {group && <BankInfoCard bank_name={group.bank_name} bank_account={group.bank_account} account_holder={group.account_holder} />}

        {/* ---- ใต้บัญชีธนาคาร: ฟอร์มอัปโหลด หรือ ผลลัพธ์ฝังในหน้า ---- */}
        {phase === 'form' && (
          <>
            <button className="mbtn gold" onClick={() => setSheetOpen(true)}>
              {MIcon.upload}อัปโหลดสลิป (Upload Slip)
            </button>
            <p className="mnote">เมื่อโอนเงินเสร็จสิ้น โปรดแนบหลักฐานการโอนเงินเพื่อให้ Host ตรวจสอบยอดชำระ</p>
          </>
        )}

        {phase === 'success' && (
          <InlineResult
            variant="success"
            title="ส่งคำขอเข้ากลุ่มสำเร็จ"
            message="ระบบได้ส่งคำขอของคุณไปยังเจ้าของกลุ่มเรียบร้อยแล้ว โปรดรอการยืนยันจากโฮสต์ในขั้นตอนถัดไป"
            waiting="รอการอนุมัติจากโฮสต์"
            primary={{ label: 'ไปที่กลุ่มของฉัน', onClick: () => navigate(group ? '/member/group/' + group.group_id : '/groups') }}
          />
        )}

        {phase === 'fail' && (
          <InlineResult
            variant="error"
            title="ขออภัย คำขอเข้าร่วมไม่สำเร็จ"
            message={failMsg}
            retry={{ label: 'อัปโหลดสลิป (Upload Slip)', onClick: retryUpload }}
          />
        )}
      </main>

      {/* ชีตอัปโหลดสลิป */}
      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)}>
        <div className="sheet-head">
          <h2>ส่งหลักฐานของคุณ</h2>
          <p>กรุณาแนบรูปภาพสลิปธนาคารที่เห็นยอดเงินและวันที่ชัดเจน</p>
        </div>
        <div className="sheet-body">
          <SlipUploader onChange={setSlip} />
          <button className="mbtn green" style={{ marginTop: 20 }} disabled={!slip || busy} onClick={confirmSend}>
            {MIcon.shield}ยืนยันการส่งหลักฐาน
          </button>
        </div>
      </BottomSheet>
      {toast}
    </div>
  );
}
