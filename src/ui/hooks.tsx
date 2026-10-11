/* SubSub · hooks ที่ใช้ร่วมกัน (toast / กันกดซ้ำ) · ui/hooks.tsx */
import { useState, useCallback, useEffect, useRef } from 'react';
import { errorMessage } from '../api/errors';

/* ---------- hook แสดง toast ----------
   [H7] เก็บ timer ใน useRef: เรียก toast ซ้อนกัน timer ของอันเก่าจะถูกยกเลิก
        (เดิม toast B ถูกลบก่อนเวลาเพราะ timer ของ A) + clear ตอน unmount */
export function useToast() {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((m: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMsg(m);
    timer.current = setTimeout(() => { setMsg(null); timer.current = null; }, 2600);
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const node = <div className={'toast' + (msg ? ' on' : '')} role="status" aria-live="polite">{msg}</div>;
  return { show, node };
}

/* ---------- hook กันกดซ้ำ + แสดง error ----------
   [H9] ใช้ ref (ไม่ใช่ state อย่างเดียว) เพราะ setState ไม่ทันเมื่อกดสองครั้งติดกันใน tick เดียว
   [C4] ทุก action ที่ล้มเหลว (เช่น backend ตอบ error) แสดงข้อความภาษาไทยให้ผู้ใช้ */
export function useGuard(show: (m: string) => void) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const guard = useCallback(async (fn: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await fn(); }
    catch (e) { show(errorMessage(e)); }
    finally { running.current = false; setBusy(false); }
  }, [show]);
  return { busy, guard };
}
