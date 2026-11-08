/* =====================================================================
   SubSub · หน้าภาพรวม (Dashboard) · pages/DashboardPage.tsx
   อ้างอิงดีไซน์ Figma — การ์ดสรุป + แถบหมวดหมู่ + โดนัท + กราฟแท่งย้อนหลัง
   ต่อ DB จริง (ทาง B) — ไม่ใช้ mock, รายปีคิดตามเดือนสะสมจริง
   [D2] ทุกส่วนตามโหมดที่เลือก (รายเดือน/รายปี):
        เทียบช่วงก่อน · แถบหมวดพร้อมเพิ่ม/ลด · กราฟแท่งซ้อนตามสีหมวด · อินไซต์แนวโน้ม
   ===================================================================== */
import { Suspense, useCallback, useState } from 'react';
import {
  PieChart, Pie, Cell, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, Tooltip,
} from 'recharts';
import { api } from '../api';
import type { Category } from '../shared/types';
import { TREND_CATEGORIES, type SpendingTrend, type TrendBucket } from '../shared/billing';
import { CATEGORY_LABEL } from '../lib/display';
import { NavBar, useToast, baht, baht2, BrandLogo } from '../ui';
import { useLoader } from '../lib/useLoader';
import { DevPanels } from '../dev';


/* สีแต่ละหมวด (คงตามดีไซน์ Figma) */
const CAT_COLOR: Record<Category, string> = {
  Entertainment: '#3FB24E',
  Music:         '#E5A81F',
  Productivity:  '#8A5A16',
  Other:         '#C9C9C9',
};

/** เทียบยอด 2 ช่วง → ทิศทาง + % (ก่อนหน้า 0 = "ใหม่", ไม่มีทั้งคู่ = none) */
type Change = { kind: 'up' | 'down'; pct: number; diff: number } | { kind: 'same' | 'new' | 'gone' | 'none' };
function change(cur: number, prev: number): Change {
  if (!(prev > 0)) return cur > 0 ? { kind: 'new' } : { kind: 'none' };
  if (!(cur > 0)) return { kind: 'gone' };
  const pct = Math.round(((cur - prev) / prev) * 100);
  if (pct === 0) return { kind: 'same' };
  return { kind: pct > 0 ? 'up' : 'down', pct: Math.abs(pct), diff: Math.abs(cur - prev) };
}

/** ข้อความอินไซต์ (ให้ผู้ใช้เห็นแนวโน้มของตัวเอง) */
type Insight = { tone: 'up' | 'down' | 'info'; text: string };
function buildInsights(tr: SpendingTrend): Insight[] {
  const out: Insight[] = [];
  const monthly = tr.mode === 'monthly';
  const unit = monthly ? 'เดือน' : 'ปี';
  const cur = tr.current, prev = tr.previous;
  const done = tr.buckets.slice(0, -1); // ช่วงที่จบแล้ว (ไม่รวมช่วงปัจจุบันที่ยังไม่ครบ)

  if (!(cur.total > 0) && !done.some(b => b.total > 0)) {
    return [{ tone: 'info', text: `ยังไม่มีค่าใช้จ่ายพอให้สรุปแนวโน้ม ลองเพิ่มบริการหรือเข้ากลุ่มก่อนนะ` }];
  }

  // 1) แนวโน้มต่อเนื่องของช่วงที่จบแล้ว
  let streak = 0, dir: 'up' | 'down' | null = null;
  for (let i = done.length - 1; i > 0; i--) {
    const d = done[i].total > done[i - 1].total ? 'up' : done[i].total < done[i - 1].total ? 'down' : null;
    if (!d || (dir && d !== dir)) break;
    dir = d; streak++;
  }
  if (dir && streak >= 2) {
    const from = done[done.length - 1 - streak].label, to = done[done.length - 1].label;
    out.push({ tone: dir, text: `ค่าใช้จ่าย${dir === 'up' ? 'เพิ่มขึ้น' : 'ลดลง'}ต่อเนื่อง ${streak} ${unit} (${from} → ${to})` });
  }

  // 2) เทียบค่าเฉลี่ย (รายเดือน: เฉลี่ยเดือนที่จบแล้วที่มีค่าใช้จ่าย)
  if (monthly) {
    const past = done.filter(b => b.total > 0);
    if (past.length >= 2 && cur.total > 0) {
      const avg = past.reduce((s, b) => s + b.total, 0) / past.length;
      const pct = Math.round(((cur.total - avg) / avg) * 100);
      if (Math.abs(pct) >= 5) {
        out.push({ tone: pct > 0 ? 'up' : 'down',
          text: `เดือนนี้${pct > 0 ? 'สูง' : 'ต่ำ'}กว่าค่าเฉลี่ย ${past.length} เดือนก่อน (${baht2(avg)} บาท) อยู่ ${Math.abs(pct)}%` });
      } else {
        out.push({ tone: 'info', text: `เดือนนี้ใกล้เคียงค่าเฉลี่ย ${past.length} เดือนก่อน (${baht2(avg)} บาท)` });
      }
    }
  }

  // 3) หมวดที่เพิ่ม/ลดมากที่สุด เทียบช่วงก่อน
  const deltas = TREND_CATEGORIES.map(c => ({ c, d: cur.byCategory[c] - prev.byCategory[c] }));
  const up = deltas.filter(x => x.d > 0).sort((a, b) => b.d - a.d)[0];
  const down = deltas.filter(x => x.d < 0).sort((a, b) => a.d - b.d)[0];
  const vs = monthly ? 'เดือนก่อน' : 'ช่วงเดียวกันปีก่อน';
  if (up) {
    const p = prev.byCategory[up.c];
    out.push({ tone: 'up', text: `หมวด${CATEGORY_LABEL[up.c]}เพิ่มขึ้นมากที่สุด +${baht2(up.d)} บาท` +
      (p > 0 ? ` (+${Math.round((up.d / p) * 100)}%)` : ' (เพิ่งเริ่มมี)') + ` จาก${vs}` });
  }
  if (down) {
    const p = prev.byCategory[down.c];
    out.push({ tone: 'down', text: `หมวด${CATEGORY_LABEL[down.c]}ลดลงมากที่สุด −${baht2(-down.d)} บาท (−${Math.round((-down.d / p) * 100)}%) จาก${vs}` });
  }

  // 4) หมวดที่เป็นสัดส่วนมากที่สุด
  if (cur.total > 0) {
    const top = TREND_CATEGORIES.slice().sort((a, b) => cur.byCategory[b] - cur.byCategory[a])[0];
    const share = Math.round((cur.byCategory[top] / cur.total) * 100);
    out.push({ tone: 'info', text: `${CATEGORY_LABEL[top]}เป็นสัดส่วนมากที่สุด ${share}% ของ${monthly ? 'เดือนนี้' : 'ปีนี้'}` });
  }

  // 5) ชวนทบทวน (ตกผลึก) เมื่อมีหมวดที่เพิ่มขึ้น
  if (up) out.push({ tone: 'info', text: `หมวด${CATEGORY_LABEL[up.c]}เพิ่มขึ้น ลองเช็กว่ายังใช้ทุกบริการในหมวดนี้คุ้มอยู่ไหม` });
  return out;
}

/** ป้ายเพิ่ม/ลดเล็กๆ ท้ายแถบหมวด */
function ChangeChip({ ch }: { ch: Change }) {
  if (ch.kind === 'up' || ch.kind === 'down') {
    return <span className={'dash-chg ' + ch.kind}>{ch.kind === 'up' ? '↑' : '↓'} {ch.pct}%</span>;
  }
  if (ch.kind === 'new') return <span className="dash-chg up">ใหม่</span>;
  if (ch.kind === 'gone') return <span className="dash-chg down">↓ 100%</span>;
  if (ch.kind === 'same') return <span className="dash-chg same">เท่าเดิม</span>;
  return null;
}

export default function DashboardPage() {
  const { show, node: toast } = useToast();
  const [view, setView] = useState<'monthly' | 'yearly'>('monthly');

  // [C1] ยอดคิดตาม "วันที่ถูกเรียกเก็บจริง" — รายการรายปีนับเฉพาะเดือนที่ตัดรอบ (ไม่คูณ 12 อีก)
  const load = useCallback(async () => {
    const [d, tm, ty] = await Promise.all([
      api.getDashboard(), api.getSpendingTrend('monthly'), api.getSpendingTrend('yearly'),
    ]);
    return { d, tm, ty };
  }, []);
  const { data: loaded, loading, reload } = useLoader(load);
  const data = loaded?.d;

  if (loading || !data || !loaded) {
    return (
      <div className="phone">
        <header className="topbar"><BrandLogo /></header>
        <main className="screen"><div className="wrap">
          <div className="skel" style={{ height: 140, marginBottom: 20 }} />
          <div className="skel" style={{ height: 120 }} />
        </div></main>
        <NavBar current="overview" />
      </div>
    );
  }

  const monthly = view === 'monthly';
  const tr = monthly ? loaded.tm : loaded.ty;
  const cur: TrendBucket = tr.current;
  const prev: TrendBucket = tr.previous;
  const total = monthly ? data.monthTotal : data.yearTotal;
  const cats = TREND_CATEGORIES.map(c => ({
    category: c,
    label: CATEGORY_LABEL[c],
    amount: cur.byCategory[c],
    percent: cur.total > 0 ? Math.round((cur.byCategory[c] / cur.total) * 100) : 0,
    /* ยอดน้อยมากจนปัดเป็น 0% → แสดง <1% (กันเห็น 0% ทั้งที่มีค่าใช้จ่าย) */
    pctText: cur.byCategory[c] > 0 && Math.round((cur.byCategory[c] / cur.total) * 100) === 0 ? '<1%' : (cur.total > 0 ? Math.round((cur.byCategory[c] / cur.total) * 100) : 0) + '%',
    ch: change(cur.byCategory[c], prev.byCategory[c]),
  }));
  const donutData = cats.filter(c => c.amount > 0)
    .map(c => ({ label: c.label, amount: c.amount, color: CAT_COLOR[c.category], name: c.category }));
  const stacked = tr.buckets.map(b => ({ label: b.label, total: b.total, ...b.byCategory }));
  const usedCats = TREND_CATEGORIES.filter(c => tr.buckets.some(b => b.byCategory[c] > 0));
  const insights = buildInsights(tr);
  const vsText = monthly ? 'จากเดือนก่อน' : 'จากช่วงเดียวกันปีก่อน';

  /* เทียบช่วงก่อน — ลด=เขียว, เพิ่ม=ส้ม (รายปีเทียบ 1 ม.ค.–วันนี้ ของปีก่อน) */
  const diff = change(total, monthly ? data.prevMonthTotal : prev.total);

  return (
    <div className="phone">
      <header className="topbar"><BrandLogo /></header>

      <main className="screen">
        <div className="wrap">
          {/* การ์ดสรุป + ปุ่มสลับ รายเดือน/รายปี */}
          <div className="dash-hero">
            <div className="dash-hero-top">
              <span className="dash-hero-label">
                {monthly ? 'ค่าใช้จ่ายเดือนนี้' : 'ค่าใช้จ่ายสะสมปีนี้'}
              </span>
              <div className="dash-toggle">
                <button aria-pressed={monthly} onClick={() => setView('monthly')}>รายเดือน</button>
                <button aria-pressed={!monthly} onClick={() => setView('yearly')}>รายปี</button>
              </div>
            </div>
            <div className="dash-hero-amount">{baht2(total)} <span>บาท</span></div>
            {diff.kind !== 'none' && (
              <div className={'dash-diff ' + (diff.kind === 'gone' ? 'down' : diff.kind)}>
                {diff.kind === 'up' && <><span className="dash-diff-arw">↑</span>เพิ่มขึ้น {diff.pct}% {vsText}</>}
                {diff.kind === 'down' && <><span className="dash-diff-arw">↓</span>ลดลง {diff.pct}% {vsText}</>}
                {diff.kind === 'gone' && <><span className="dash-diff-arw">↓</span>ลดลง 100% {vsText}</>}
                {diff.kind === 'same' && <>เท่ากับ{monthly ? 'เดือนก่อน' : 'ช่วงเดียวกันปีก่อน'}</>}
                {diff.kind === 'new' && <>เริ่มมีค่าใช้จ่าย{monthly ? 'เดือนนี้' : 'ปีนี้'}</>}
              </div>
            )}
            <div className="dash-hero-divider" />
            <div className="dash-hero-year">
              {monthly ? 'ค่าใช้จ่ายสะสมปีนี้' : 'ค่าใช้จ่ายเดือนนี้'}
              {' '}<b>{baht2(monthly ? data.yearTotal : data.monthTotal)} บาท</b>
            </div>
            <div className="dash-hero-year">
              {monthly ? 'เดือนก่อน' : `ช่วงเดียวกันปี ${prev.label}`} <b>{baht2(prev.total)} บาท</b>
            </div>
            <div className="dash-hero-year">
              ภาระเฉลี่ยต่อเดือน <b>{baht2(data.monthlyAverage)} บาท</b>
            </div>
          </div>

          {/* [D2] อินไซต์ — สรุปแนวโน้มให้ผู้ใช้ทบทวนการใช้จ่ายของตัวเอง */}
          <div className="dash-card">
            <div className="dash-card-title">สรุปแนวโน้ม{monthly ? 'รายเดือน' : 'รายปี'}</div>
            <ul className="dash-insights">
              {insights.map((it, i) => (
                <li key={i} className={'dash-ins ' + it.tone}>
                  <span className="dash-ins-ic" aria-hidden="true">{it.tone === 'up' ? '↑' : it.tone === 'down' ? '↓' : '•'}</span>
                  <span>{it.text}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* แถบแบ่งตามหมวดหมู่ + เพิ่ม/ลดเทียบช่วงก่อน */}
          <div className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title" style={{ margin: 0 }}>แบ่งตามหมวดหมู่</div>
              <span className="dash-card-sub">เทียบ{monthly ? 'เดือนก่อน' : 'ช่วงเดียวกันปีก่อน'}</span>
            </div>
            <div style={{ marginTop: 16 }}>
              {cats.map(c => (
                <div className="dash-bar-row" key={c.category}>
                  <div className="dash-bar-head">
                    <span><i className="dot-cat" style={{ background: CAT_COLOR[c.category] }} />{c.label}</span>
                    <span className="dash-bar-val">{baht2(c.amount)} ({c.pctText}) <ChangeChip ch={c.ch} /></span>
                  </div>
                  <div className="dash-bar-track">
                    <div className="dash-bar-fill" style={{ width: c.percent + '%', background: CAT_COLOR[c.category] }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* โดนัทชาร์ต (recharts) */}
          <div className="dash-card">
            <div className="dash-card-title">ภาพรวมค่าใช้จ่าย{monthly ? 'เดือนนี้' : 'ปีนี้'}</div>
            {cur.total > 0 ? (
              <>
                <div style={{ position: 'relative', width: '100%', height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donutData} dataKey="amount" nameKey="label"
                        cx="50%" cy="50%" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">
                        {donutData.map(d => <Cell key={d.name} fill={d.color} />)}
                      </Pie>
                      <Tooltip formatter={(v) => [baht(Number(v)), 'ยอดรวม']}
                        contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,.1)', fontSize: 13 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="dash-donut-center"><b>100%</b></div>
                </div>
                <div className="dash-legend">
                  {cats.filter(c => c.amount > 0).map(c => (
                    <div className="dash-legend-item" key={c.category}>
                      <div className="dash-legend-pct" style={{ color: CAT_COLOR[c.category] }}>{c.pctText}</div>
                      <div className="dash-legend-lbl"><i style={{ background: CAT_COLOR[c.category] }} />{c.label}</div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ fontSize: 13, color: 'var(--ink-3)', textAlign: 'center', padding: '30px 0' }}>
                ยังไม่มีค่าใช้จ่ายใน{monthly ? 'เดือนนี้' : 'ปีนี้'}
              </div>
            )}
          </div>

          {/* [D2] กราฟแท่งซ้อนตามสีหมวด — รายเดือน 6 เดือน / รายปี 3 ปี */}
          <div className="dash-card">
            <div className="dash-card-head">
              <div className="dash-card-title" style={{ margin: 0 }}>แนวโน้มค่าใช้จ่ายย้อนหลัง</div>
              <span className="dash-card-sub">{monthly ? '6 เดือนล่าสุด' : '3 ปีล่าสุด (ปีนี้ถึงวันนี้)'}</span>
            </div>
            <div style={{ width: '100%', height: 200, marginTop: 12 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stacked} margin={{ top: 10, right: 5, left: -14, bottom: 0 }}>
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip cursor={{ fill: 'rgba(0,0,0,.03)' }}
                    formatter={(v, name) => [baht2(Number(v)) + ' บาท', CATEGORY_LABEL[name as Category] ?? String(name)]}
                    contentStyle={{ borderRadius: 10, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,.1)', fontSize: 13 }} />
                  {usedCats.map(c => (
                    <Bar key={c} dataKey={c} stackId="cat" fill={CAT_COLOR[c]} maxBarSize={34} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="dash-stack-legend">
              {usedCats.map(c => (
                <span key={c}><i style={{ background: CAT_COLOR[c] }} />{CATEGORY_LABEL[c]}</span>
              ))}
            </div>
          </div>

          {/* [B11] ปุ่มทดสอบป้ายเทียบเดือนก่อน — โหลดเฉพาะ dev */}
          {DevPanels && (
            <Suspense fallback={null}>
              <DevPanels.Dashboard show={show} reload={async () => { setView('monthly'); await reload(); }} />
            </Suspense>
          )}
        </div>
      </main>

      <NavBar current="overview" />
      {toast}
    </div>
  );
}
