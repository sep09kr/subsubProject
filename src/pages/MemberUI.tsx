/* =====================================================================
   SubSub · ชิ้นส่วน UI ฝั่ง Member · pages/MemberUI.tsx
   (export เฉพาะคอมโพเนนต์ — ไอคอนอยู่ ui/memberIcons.tsx, ตรวจ/ย่อสลิปอยู่ lib/slip.ts)
   ---------------------------------------------------------------------
   พอร์ตจากคอมโพเนนต์เวอร์ชัน 25 ส.ค. (PaymentBits/SlipUploader/
   BottomSheet/ResultOverlay) — โครง & สำเนาเดิม, สไตล์ตาม App.css
   ===================================================================== */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useToast } from '../ui';
import { MIcon } from '../ui/memberIcons';
import { SLIP_ACCEPT, SLIP_MAX_MB } from '../lib/slip';

/* ---------- การ์ดบัญชีธนาคาร + ปุ่มคัดลอกเลขบัญชี ----------
   [B1] อ่านบัญชีของ Host จาก bank_name / bank_account / account_holder ของกลุ่มนั้นจริง */
export function BankInfoCard({ bank_name, bank_account, account_holder }: { bank_name: string; bank_account: string; account_holder: string }) {
  const { show, node } = useToast();
  const copy = async () => {
    if (!bank_account) return;
    try { await navigator.clipboard.writeText(bank_account.replace(/-/g, '')); } catch { /* clipboard ถูกบล็อก */ }
    show('คัดลอกเลขบัญชีแล้ว');
  };
  if (!bank_account && !bank_name) {
    return <div className="mowe">{MIcon.warn}โฮสต์ยังไม่ได้ระบุบัญชีรับเงิน กรุณาติดต่อโฮสต์ก่อนโอน</div>;
  }
  return (
    <div className="bankcard">
      <div className="bankcard-top">
        <span className="bankcard-ic">{MIcon.landmark}</span>
        <div>
          <b>{bank_name || 'บัญชีรับเงินของโฮสต์'}</b>
          <span>ชื่อบัญชี: {account_holder || '-'}</span>
        </div>
      </div>
      <div className="bankcard-no">
        <div>
          <div className="k">เลขที่บัญชี</div>
          <div className="v">{bank_account || '-'}</div>
        </div>
        {bank_account && <button className="bankcopy" onClick={copy}>{MIcon.copy}คัดลอก</button>}
      </div>
      {node}
    </div>
  );
}

/* ---------- อัปโหลดสลิป (dashed drop-zone → พรีวิว) ---------- */
export function SlipUploader({ onChange }: { onChange: (f: File | null) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [name, setName] = useState('');

  // [Medium] คืนหน่วยความจำของ object URL เมื่อเปลี่ยนรูป / ปิดหน้า (เดิมไม่เคย revoke → memory leak)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = () => inputRef.current?.click();
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setName(file.name);
    setPreview(URL.createObjectURL(file));
    onChange(file);
  };
  const clear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPreview(null); setName('');
    if (inputRef.current) inputRef.current.value = '';
    onChange(null);
  };

  return (
    <div className="slipbox">
      <input ref={inputRef} type="file" accept={SLIP_ACCEPT}
        style={{ display: 'none' }} onChange={handleFile} />
      {!preview ? (
        <button type="button" className="slipdrop" onClick={pick}>
          <span className="up">{MIcon.imageup}</span>
          <span className="u1">เลือกรูปภาพสลิปจากเครื่องของคุณ</span>
          <span className="u2">รองรับไฟล์ JPG หรือ PNG (สูงสุด {SLIP_MAX_MB}MB)</span>
        </button>
      ) : (
        <div className="slippreview">
          <img src={preview} alt="สลิป" />
          <div className="meta">
            <b>{name || 'slip.jpg'}</b>
            <span>แนบไฟล์เรียบร้อยแล้ว</span>
          </div>
          <button className="rm" aria-label="ลบไฟล์" onClick={clear}>{MIcon.x}</button>
        </div>
      )}
    </div>
  );
}

/* ---------- bottom sheet ---------- */
export function BottomSheet({ open, onClose, children }: {
  open: boolean; onClose: () => void; children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="sheet-veil">
      <div className="bg" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-grip" />
        {children}
      </div>
    </div>
  );
}

/* ---------- confirm body (เนื้อหาในชีตยืนยัน) ---------- */
export function ConfirmBody({ tone, title, message, confirmLabel, onConfirm, onCancel }: {
  tone: 'neutral' | 'danger'; title: string; message: string;
  confirmLabel: string; onConfirm: () => void; onCancel: () => void;
}) {
  const danger = tone === 'danger';
  return (
    <div className="confirm">
      <div className={'cic ' + tone}>{danger ? MIcon.logout : MIcon.warn}</div>
      <h2>{title}</h2>
      <p>{message}</p>
      <div className="confirm-acts">
        {danger
          ? <button className="danger" onClick={onConfirm}>{MIcon.logout}{confirmLabel}</button>
          : <button className="ink" onClick={onConfirm}>{confirmLabel}</button>}
        <button className="mghost" onClick={onCancel}>ยกเลิก</button>
      </div>
    </div>
  );
}

/* ---------- result overlay (สำเร็จ / ไม่สำเร็จ) ---------- */
export function ResultOverlay({ open, variant = 'success', title, message, children, action, onClose }: {
  open: boolean; variant?: 'success' | 'error'; title: string; message?: string;
  children?: ReactNode; action?: { label: string; onClick: () => void }; onClose: () => void;
}) {
  if (!open) return null;
  const err = variant === 'error';
  return (
    <div className="result-veil">
      <div className="bg" onClick={onClose} />
      <div className="result">
        <div className={'result-ic ' + (err ? 'err' : 'ok')}>
          <div className="in">{err ? MIcon.xbig : MIcon.check}</div>
        </div>
        <h2>{title}</h2>
        {message && <p>{message}</p>}
        {children && <div className="result-extra">{children}</div>}
        {action && <button className="cta" onClick={action.onClick}>{action.label}</button>}
      </div>
    </div>
  );
}

/* ---------- ผลลัพธ์แบบฝังในหน้า (แทน pop-up) — ข้อ 4,7 ---------- */
export function InlineResult({
  variant, title, message, waiting, primary, retry,
}: {
  variant: 'success' | 'error';
  title: string;
  message?: string;
  waiting?: string;                                   // ข้อความแถบ "รอการอนุมัติ"
  primary?: { label: string; onClick: () => void };   // ปุ่มหลัก (สำเร็จ)
  retry?: { label: string; onClick: () => void };     // ปุ่มลองใหม่ (ไม่สำเร็จ)
}) {
  const err = variant === 'error';
  return (
    <div className={'mresult ' + (err ? 'err' : 'ok')}>
      <div className="mresult-ic">
        <div className="in">{err ? MIcon.xbig : MIcon.check}</div>
      </div>
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {waiting && (
        <div className="mresult-wait"><span className="dot" />{waiting}</div>
      )}
      {primary && <button className="cta" onClick={primary.onClick}>{primary.label}</button>}
      {retry && (
        <button className="retry" onClick={retry.onClick}>{MIcon.upload}{retry.label}</button>
      )}
    </div>
  );
}

/* ---------- [B2] การ์ดค้างชำระ + นับถอยหลังก่อนถูกนำออก (5 → 1) ---------- */
export function KickCountdown({ daysLate, kickInDays, kickDate, waiting }: {
  daysLate: number; kickInDays: number | null; kickDate: string | null; waiting: boolean;
}) {
  const steps = [5, 4, 3, 2, 1];
  return (
    <div className="mkick" role="alert">
      <div className="mkick-top">{MIcon.warn}<b>ค้างชำระ {daysLate} วัน</b></div>
      {waiting || kickInDays === null ? (
        <p className="mkick-sub">ส่งสลิปแล้ว — รอโฮสต์ตรวจสอบ (ระหว่างรอตรวจจะไม่ถูกนำออก)</p>
      ) : (
        <>
          <p className="mkick-sub">
            {kickInDays > 0
              ? <>อีก <b className="mkick-n">{kickInDays}</b> วันจะถูกนำออกจากกลุ่มอัตโนมัติ{kickDate ? ` (${kickDate})` : ''}</>
              : <>ครบกำหนดนำออกวันนี้ กรุณาชำระทันที</>}
          </p>
          <div className="mkick-steps" aria-hidden="true">
            {steps.map(n => <span key={n} className={n === kickInDays ? 'on' : n > (kickInDays ?? 0) ? 'past' : ''}>{n}</span>)}
          </div>
        </>
      )}
    </div>
  );
}
