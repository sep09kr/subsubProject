/* =====================================================================
   SubSub · hook โหลดข้อมูลแบบ async ที่ปลอดภัยจาก race · lib/useLoader.ts
   ---------------------------------------------------------------------
   [Medium] แก้ปัญหา useEffect async ไม่มี cancel: ถ้าสลับ route เร็ว ๆ ผลลัพธ์ของ
   คำขอเก่าที่มาถึงช้ากว่าจะไม่ทับข้อมูลของคำขอใหม่ (นับลำดับด้วย latest)
   และเมื่อ load เปลี่ยน (เช่น id ใน URL เปลี่ยน) จะไม่แสดงข้อมูลของ id เก่าค้างไว้
   ---------------------------------------------------------------------
   หมายเหตุ: แนะนำให้เปลี่ยนเป็น TanStack Query เมื่อติดตั้งแพ็กเกจได้
   (npm i @tanstack/react-query) — API ของ hook นี้ตั้งใจให้คล้ายกันเพื่อย้ายง่าย
   ===================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Loaded<T> {
  data: T | undefined;
  loading: boolean;
  error: unknown;
  reload: () => Promise<void>;
}

interface State<T> { src: unknown; data?: T; error: unknown }

/** load ต้องห่อด้วย useCallback ที่ฝั่งผู้เรียก — deps เปลี่ยนเมื่อไรจะโหลดใหม่อัตโนมัติ */
export function useLoader<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<State<T>>({ src: null, error: null });
  const latest = useRef(0);

  useEffect(() => {
    let alive = true;
    const id = ++latest.current;
    load().then(
      data => { if (alive && id === latest.current) setState({ src: load, data, error: null }); },
      error => { if (alive && id === latest.current) setState({ src: load, error }); },
    );
    return () => { alive = false; };
  }, [load]);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const data = await load();
      if (id === latest.current) setState({ src: load, data, error: null });
    } catch (error) {
      if (id === latest.current) setState(s => ({ ...s, src: load, error }));
    }
  }, [load]);

  const fresh = state.src === load;
  return { data: fresh ? state.data : undefined, loading: !fresh, error: fresh ? state.error : null, reload };
}
