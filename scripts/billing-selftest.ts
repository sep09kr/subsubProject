/* SubSub · self-test ของกฎรอบบิล (src/shared/billing.ts) — รัน: npm run test:billing  (Node 22.6+)
   ทดสอบ B2/B3/B6/B7/B9/B12 + C1/C2/C3 + เงินสตางค์ แบบไม่ต้องเปิดเบราว์เซอร์ */
/* eslint-disable @typescript-eslint/no-explicit-any -- fixture แบบย่อเพื่อความกระชับของเทสต์ */
import { firstBillingDate, cycleStart, cycleIndexAt, nextCycleStart, memberBillStatus, planLeave, memberQuote, pricingAt, upcomingDue,
  rescheduleCycles, cycleAmount, cycleInfo, memberCharges, subscriptionCharges, bucketByMonth, cycleStartsBetween, sharesAt } from '../src/shared/billing.ts';
import { toISODateTH, addMonthsKeepDay, monthIndex } from '../src/shared/date.ts';
import { toSatang, splitShare, satangToDecimal } from '../src/shared/money.ts';
const eq=(a:any,b:any,msg:string)=>{ const ok=JSON.stringify(a)===JSON.stringify(b); console.log((ok?'PASS':'FAIL')+' '+msg+(ok?'':`  got=${JSON.stringify(a)} want=${JSON.stringify(b)}`)); if(!ok) process.exitCode=1; };
// B6
eq(toISODateTH(new Date('2026-10-04T18:30:00Z')),'2026-10-05','B6 01:30 Bangkok = 5 Oct');
// B7
eq(firstBillingDate('2026-10-05',20),'2026-10-20','B7 create 5 Oct, day 20');
eq(firstBillingDate('2026-10-25',20),'2026-11-20','B7 create 25 Oct, day 20 -> Nov');
eq(firstBillingDate('2026-09-30',31),'2026-09-30','B7 day 31 in Sep -> 30 Sep (not 1 Oct)');
const g31:any={billing_date:'2027-01-31',_billing_day:31,_billing_cycle:'monthly',total_price:'400',max_slots:4};
eq([0,1,2,3].map(n=>cycleStart(g31,n)),['2027-01-31','2027-02-28','2027-03-31','2027-04-30'],'B7 no drift 31->28->31');
eq(addMonthsKeepDay('2028-01-31',1,31),'2028-02-29','leap year');
// cycles
const g:any={group_id:'g',billing_date:'2027-01-20',_billing_day:20,_billing_cycle:'monthly',total_price:'400',max_slots:4};
eq(cycleIndexAt(g,'2027-01-19'),-1,'before first');
eq(cycleIndexAt(g,'2027-02-20'),1,'on 2nd start');
eq(nextCycleStart(g,'2027-02-20'),'2027-03-20','next after start');
eq(upcomingDue(g,'2027-02-20'),{date:'2027-02-20',days:0},'due today');
// member joined 20 Jan (paid join), billing statuses for Feb 20 cycle
const m:any={member_id:'m',group_id:'g',user_id:'u',joined_date:'2027-01-20',role:'Member',status:'Active'};
const st=(today:string,pays:any[]=[] , mm:any=m)=>memberBillStatus(g,mm,pays,today);
const s=(t:string,p:any[]=[],mm:any=m)=>{const b=st(t,p,mm);return [b.phase,b.target,b.daysUntilDue,b.canUpload,b.kickInDays,b.amount];};
eq(s('2027-02-16'),['settled',null,4,false,null,100],'D-4 settled');
eq(s('2027-02-17'),['window','2027-02-20',3,true,null,100],'B3 D-3 window opens');
eq(s('2027-02-20'),['due','2027-02-20',0,true,10,100],'D0 due');
eq(s('2027-02-24'),['due','2027-02-20',-4,true,6,100],'D+4 still due');
eq(s('2027-02-25'),['overdue','2027-02-20',-5,true,5,100],'B2 D+5 overdue, kick in 5');
eq(s('2027-03-01'),['overdue','2027-02-20',-9,true,1,100],'D+9 kick in 1');
eq(st('2027-03-02').kickDate,'2027-03-02','D+10 kickDate = today');
const waiting=[{payment_id:'p',status:'Waiting',_kind:'cycle',_cycle:'2027-02-20',submitted_at:'2027-02-26T03:00:00Z',amount:'100'}];
eq(s('2027-02-26',waiting),['overdue','2027-02-20',-6,false,null,100],'Waiting -> no kick, no upload');
const paidEarly=[{payment_id:'p',status:'Verified',_kind:'cycle',_cycle:'2027-02-20',submitted_at:'2027-02-18T03:00:00Z',amount:'100'}];
eq(s('2027-02-21',paidEarly)[0],'settled','paid in window -> settled after start');
eq(s('2027-03-17',paidEarly),['window','2027-03-20',3,true,null,100],'B3 RENEWAL: next month window opens again');
const paidLate=[{payment_id:'p',status:'Verified',_kind:'cycle',_cycle:'2027-02-20',submitted_at:'2027-02-27T03:00:00Z',amount:'100'}];
eq(s('2027-03-17',paidLate)[0],'window','paid late last month still gets new window (old bug B3)');
eq(s('2027-03-21',paidLate)[0],'due','unpaid March after due -> due (old bug B2/B4 showed paid/locked)');
// leave per user example: cycle Jan20, request leave Feb 5 -> must pay? joined Jan 20 so Jan cycle covered. use joined Dec
const m2:any={...m,joined_date:'2026-12-20'};
const gl:any={...g,billing_date:'2026-12-20'};
const plan=planLeave(gl,m2,[],'2027-02-05');
eq(plan,{waived:'2027-02-20',effective:'2027-03-20'},'B9.2 leave: waive Feb20, effective Mar20');
const m2l={...m2,leaving:true,_leave_effective:plan.effective,_waived_cycles:[plan.waived]};
const b1=memberBillStatus(gl,m2l,[],'2027-02-05');
eq([b1.phase,b1.target],['overdue','2027-01-20'],'leaving but Jan cycle unpaid -> still overdue (must pay Jan)');
const janPaid=[{payment_id:'j',status:'Verified',_kind:'cycle',_cycle:'2027-01-20',submitted_at:'2027-01-21T03:00:00Z',amount:'100'}];
eq(memberBillStatus(gl,m2l,janPaid,'2027-02-18').phase,'leaving','leaving + Jan paid -> no window for waived Feb');
eq(memberBillStatus(gl,m2l,janPaid,'2027-03-05').phase,'leaving','during waived cycle -> leaving');
// pro-rata
const q=memberQuote(g,'2027-02-13');
eq([q.usedDays,q.daysInCycle,q.firstAmount,q.totalDue,q.nextDue],[7,31,22.58,122.58,'2027-02-20'],'pro-rata 7/31 days (Jan20-Feb20 = 31 days)');
eq(memberQuote(g,'2027-02-20').prorated,false,'join on cycle start = full');
// B12 pricing by cycle
const gp:any={...g,_pricing_history:[{from:'1970-01',price:'400',max_slots:4},{from:'2027-02-20',price:'600',max_slots:4}]};
eq([pricingAt(gp,'2027-02-01').price,pricingAt(gp,'2027-02-19').price,pricingAt(gp,'2027-02-20').price],[400,400,600],'B12 price switches at cycle start');
eq(memberBillStatus(gp,m,[],'2027-02-17').amount,150,'B12 window pays NEW cycle price');
// ===== ปฏิเสธสลิป -> ส่งใหม่ (reject -> resubmit) =====
// รอบ ก.พ. 20: ส่งใบ A (Waiting) ที่ D0
const rA:any={payment_id:'A',status:'Waiting',_kind:'cycle',_cycle:'2027-02-20',submitted_at:'2027-02-20T03:00:00Z',amount:'100'};
eq(s('2027-02-20',[rA]),['due','2027-02-20',0,false,null,100],'resubmit: A Waiting -> due, ส่งซ้ำไม่ได้, ไม่โดนเตะ');
eq(memberBillStatus(g,m,[rA],'2027-02-20').payment?.payment_id,'A','resubmit: ใช้ใบ A');
// โฮสต์ปฏิเสธ A (มี reviewed_at)
const rAr:any={...rA,status:'Rejected',reviewed_at:'2027-02-21T03:00:00Z'};
{const b=memberBillStatus(g,m,[rAr],'2027-02-21');
 eq([b.slip,b.payment?.payment_id,b.canUpload,b.kickInDays!==null&&b.kickInDays>0],['Rejected','A',true,true],'resubmit: ปฏิเสธ A -> ส่งใหม่ได้ + กลับมานับเตะ (ไม่เตะทันที)');}
// เมมเบอร์ส่งใหม่ B (ใบ A เก็บเป็นประวัติ)
const rB:any={payment_id:'B',status:'Waiting',_kind:'cycle',_cycle:'2027-02-20',submitted_at:'2027-02-21T06:00:00Z',amount:'100'};
{const b=memberBillStatus(g,m,[rAr,rB],'2027-02-21');
 eq([b.slip,b.payment?.payment_id,b.canUpload,b.kickInDays],['Waiting','B',false,null],'resubmit: ส่งใหม่ B -> ใช้ใบล่าสุด B, หยุดส่งซ้ำ+หยุดเตะ (ไม่ค้างที่ใบ Rejected)');}
// โฮสต์อนุมัติ B -> รอบ ก.พ. ถือว่าชำระแล้ว
const rBv:any={...rB,status:'Verified'};
eq(s('2027-02-22',[rAr,rBv])[0],'settled','resubmit: อนุมัติ B -> รอบ ก.พ. settled (ไม่ค้าง)');
// ปฏิเสธซ้ำได้: ปฏิเสธ B -> ใช้ใบล่าสุด B(Rejected), ส่งใหม่ได้อีก
const rBr:any={...rB,status:'Rejected',reviewed_at:'2027-02-22T03:00:00Z'};
{const b=memberBillStatus(g,m,[rAr,rBr],'2027-02-22');
 eq([b.slip,b.payment?.payment_id,b.canUpload],['Rejected','B',true],'resubmit: ปฏิเสธซ้ำ -> ใช้ใบล่าสุด B + ส่งใหม่ได้อีก');}

// ===== [M-money] เงินเป็นสตางค์ — ผลรวมเท่าราคาเต็มเสมอ เศษตกโฮสต์ =====
eq([toSatang('419.00'),toSatang('0.1'),toSatang(0.1+0.2),toSatang('12.345')],[41900,10,30,1235],'money: toSatang exact');
eq(splitShare(10000,3),{member:3333,host:3334},'money: 100/3 -> member 33.33, host 33.34 (sum = 100.00)');
eq(satangToDecimal(41900),'419.00','money: satang -> DECIMAL string');
{const gs:any={...g,total_price:'100',max_slots:3}; const sh=sharesAt(gs,'2027-02-20'); eq(sh.member*2+sh.host,10000,'money: shares sum to full price');}

// ===== [C2] อนุมัติช้า: ไม่โดนเตะ/ยึดเงินประกันทันทีที่อนุมัติ =====
// ขอเข้า 5 ม.ค. (ตัดรอบ 20) โฮสต์อนุมัติ 3 ก.พ. → รอบ 20 ม.ค. ค้าง แต่นับจากวันอนุมัติ
{const ml:any={...m,joined_date:'2027-01-05',approved_at:'2027-02-03T02:00:00Z'};
 const gg:any={...g,billing_date:'2026-12-20'};
 const b=memberBillStatus(gg,ml,[],'2027-02-03');
 eq([b.phase,b.target,b.dueDate,b.daysLate,b.kickDate],['due','2027-01-20','2027-02-03',0,'2027-02-13'],'C2 approved late -> due from approval day, kick at +10 (not now)');
 const old:any={...ml,approved_at:null};
 eq(memberBillStatus(gg,old,[],'2027-02-03').kickDate,'2027-01-30','C2 legacy (no approved_at) behaves as before');}

// ===== [C3] เปลี่ยนวันตัดรอบ → ตารางเดิมเดินต่อ + รอบเชื่อม pro-rata (ไม่มีช่วงฟรี) =====
{const g0:any={group_id:'g',billing_date:'2027-01-20',_billing_day:20,_billing_cycle:'monthly',total_price:'300',max_slots:3};
 // วันที่ 25 ต.ค. 2027 เปลี่ยนเป็นวันที่ 5 → ตารางเดิม 20 ต.ค., 20 พ.ย.(รอบเชื่อม 20 พ.ย.–4 ธ.ค.) แล้ว 5 ธ.ค. ตารางใหม่
 const r=rescheduleCycles(g0,'2027-10-25',{day:5,cycle:'monthly'});
 const g1:any={...g0,...r};
 eq(r.billing_date,'2027-12-05','C3 new anchor = 5 Dec');
 eq(cycleStartsBetween(g1,'2027-10-01','2028-01-31'),['2027-10-20','2027-11-20','2027-12-05','2028-01-05'],'C3 no gap: Oct20, Nov20(bridge), Dec5, Jan5');
 const bi=cycleInfo(g1,cycleIndexAt(g1,'2027-11-20'));
 eq([bi.start,bi.end,bi.naturalEnd,bi.partial],['2027-11-20','2027-12-05','2027-12-20',true],'C3 bridge cycle Nov20-Dec5 (natural Dec20)');
 eq(cycleAmount(g1,'2027-11-20'),50,'C3 bridge priced pro-rata 15/30 x 100 = 50');
 eq(cycleAmount(g1,'2027-12-05'),100,'C3 new schedule full share');
 eq(cycleIndexAt(g1,'2027-10-24'),cycleIndexAt(g0,'2027-10-24'),'C3 past cycle indices unchanged');
 // ยังไม่ถึงรอบแรก (สมาชิกแรกเข้าจ่ายถึง 20 พ.ย. แล้ว) → รอบแรกเดิมกลายเป็นรอบเชื่อม 20 พ.ย.–5 ธ.ค. ไม่มีช่วงฟรี
 const gn:any={...g0,billing_date:'2027-11-20'};
 const rn=rescheduleCycles(gn,'2027-11-01',{day:5,cycle:'monthly'});
 eq([rn.billing_date,rn._cycle_history],['2027-12-05',[{anchor:'2027-11-20',day:20,cycle:'monthly',until:'2027-12-05'}]],'C3 before first cycle -> first cycle becomes bridge (no gap after join pro-rata)');
 // สมาชิกที่ค้างรอบปัจจุบัน หนี้ไม่หายหลังเปลี่ยนวัน (บั๊กเดิม: anchor ใหม่ทำให้รอบปัจจุบันหายไป)
 const mm:any={...m,joined_date:'2027-10-01'};
 eq(memberBillStatus(g1,mm,[],'2027-10-26').target,'2027-10-20','C3 current unpaid cycle still owed after reschedule');}

// ===== [C1] รายปีไม่ถูกนับทุกเดือน =====
{const gy:any={group_id:'y',billing_date:'2027-03-15',_billing_day:15,_billing_cycle:'yearly',total_price:'1200',max_slots:4};
 const host:any={member_id:'h',group_id:'y',user_id:'h',joined_date:'2027-03-01',role:'Host',status:'Active'};
 const ch=memberCharges(gy,host,'2027-01-01','2028-12-31');
 eq(ch,[{date:'2027-03-15',amount:300},{date:'2028-03-15',amount:300}],'C1 yearly group: host charged once a year (300), not 12x');
 const by=bucketByMonth(ch); eq([by.get(monthIndex('2027-03-01')),by.get(monthIndex('2027-04-01'))],[300,undefined],'C1 only March has the yearly bill');
 const sub:any={billing_date:'2027-05-10',_billing_day:10,_billing_cycle:'yearly',price:'999',end_date:null};
 eq(subscriptionCharges(sub,'2027-01-01','2027-12-31'),[{date:'2027-05-10',amount:999}],'C1 yearly subscription once per year');
 const pend:any={...host,role:'Member',status:'Pending'};
 eq(memberCharges(gy,pend,'2027-01-01','2028-12-31'),[],'H3 pending member has no charges');}
