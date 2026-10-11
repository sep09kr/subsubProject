/* =====================================================================
   SubSub · คอมโพเนนต์ UI ที่ใช้ร่วมกัน · ui/components.tsx
   (ไฟล์นี้ export เฉพาะคอมโพเนนต์ — ให้ Vite Fast Refresh ทำงานถูกต้อง
    ไอคอน/hook/ฟอร์แมตเงิน แยกไป ui/icons.tsx · ui/hooks.tsx · ui/format.ts)
   ===================================================================== */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Category } from '../shared/types';
import logoUrl from '../assets/logo.png';
import { Icon } from './icons';

/* ---------- โลโก้แบรนด์ (มุมซ้ายบนของหน้าหลัก) ---------- */
export function BrandLogo() {
  return <img src={logoUrl} alt="SubSub" className="brand-logo" />;
}

/* ---------- nav bar (บริการ / กลุ่ม / ภาพรวม) ---------- */
export function NavBar({ current = 'group' }: { current?: string }) {
  const navigate = useNavigate();
  return (
    <nav className="nav">
      <button aria-current={current === 'service' ? 'page' : undefined} onClick={() => navigate('/service')}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
        บริการ
      </button>
      <button aria-current={current === 'group' ? 'page' : undefined} onClick={() => navigate('/groups')}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="9" cy="8" r="3.2" /><circle cx="17" cy="9" r="2.4" /><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" /><path d="M17 14c2.2 0 3.8 1.5 3.8 3.5" /></svg>
        กลุ่ม
      </button>
      <button aria-current={current === 'overview' ? 'page' : undefined} onClick={() => navigate('/dashboard')}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 20V10M12 20V4M19 20v-7" /></svg>
        ภาพรวม
      </button>
    </nav>
  );
}

/* ---------- ตัวเลือกหมวดหมู่แบบแถว (ดีไซน์ Figma ใหม่) ---------- */
const CAT_ICON: Record<Category, ReactNode> = {
  Entertainment: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8Z" /><path d="m3.5 8 3-4 3.2 3.4M9.7 3.4l3.2 3.4M15.6 3.1l3 3.5" /></svg>
  ),
  Music: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></svg>
  ),
  Productivity: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></svg>
  ),
  Other: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
  ),
};
/* ---------- ไอคอนหมวดหมู่ (SVG ไล่เฉดเขียว-ทอง) — ใช้ในการ์ด/หัวข้อ ---------- */
const CAT_PATHS: Record<Category, ReactNode> = {
  Entertainment: (<><path d="M3 8h18v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8Z" /><path d="m3.5 8 3-4 3.2 3.4M9.7 3.4l3.2 3.4M15.6 3.1l3 3.5" /></>),
  Music: (<><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></>),
  Productivity: (<><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" /></>),
  Other: (<><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></>),
};
export function CategoryIcon({ category }: { category: Category }) {
  const fillMode = category === 'Other';
  return (
    <svg width="24" height="24" viewBox="0 0 24 24"
      fill={fillMode ? 'url(#catGrad)' : 'none'}
      stroke={fillMode ? 'none' : 'url(#catGrad)'}
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id="catGrad" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="1.5%" stopColor="#77C200" />
          <stop offset="99.5%" stopColor="#E5A000" />
        </linearGradient>
      </defs>
      {CAT_PATHS[category] ?? CAT_PATHS.Other}
    </svg>
  );
}

const CAT_ROWS: { key: Category; label: string }[] = [
  { key: 'Entertainment', label: 'บันเทิง' },
  { key: 'Music', label: 'เพลง' },
  { key: 'Productivity', label: 'งาน' },
  { key: 'Other', label: 'อื่น ๆ' },
];

export function CategoryPicker({ value, onChange }: {
  value: Category | ''; onChange: (c: Category) => void;
}) {
  return (
    <div className="catlist">
      {CAT_ROWS.map(c => (
        <button type="button" key={c.key} className="catrow"
          aria-pressed={value === c.key} onClick={() => onChange(c.key)}>
          <span className="catic">{CAT_ICON[c.key]}</span>
          <span className="catlbl">{c.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- กล่องแจ้งเตือน (เส้นขอบ + ไอคอน !) ---------- */
export function ReminderAlert({ text }: { text: string }) {
  return (
    <div className="remind" role="note">
      <span className="remind-ic">{Icon.bang}</span>
      <span>{text}</span>
    </div>
  );
}
