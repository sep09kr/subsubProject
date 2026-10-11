/* =====================================================================
   SubSub · ฟอร์มกลุ่ม (ใช้ร่วมกันหน้า สร้าง / แก้ไข) · components/GroupForm.tsx
   ---------------------------------------------------------------------
   [1.4] เดิม CreatePage กับ EditPage มีโค้ดฟอร์ม + validation ซ้ำกันเกือบ 200 บรรทัด
         แก้ที่หนึ่งแล้วลืมอีกที่ (เช่น EditPage ไม่มีกันกดซ้ำ) → รวมเป็นคอมโพเนนต์เดียว
   [H8]  ตรวจจำนวนเต็ม/ช่วงค่า/ทศนิยมเงิน ด้วย lib/validate.ts
   [H9]  ปุ่มยืนยันกันกดซ้ำด้วย useGuard
   [C1]  ป้ายราคาเปลี่ยนตามรอบบิล (บาท/เดือน ↔ บาท/ปี)
   ===================================================================== */
import { useState } from 'react';
import type { Category, CreateGroupInput } from '../shared/types';
import type { GroupFormValues } from './groupFormValues';
import { firstBillingDate } from '../shared/billing';
import { fmtDateTH } from '../shared/date';
import { todayTH } from '../lib/clock';
import { cycleUnit } from '../lib/display';
import { intInRange, validMoney, MAX_SLOTS } from '../lib/validate';
import { useToast, useGuard, CategoryPicker, ReminderAlert } from '../ui';
import DatePicker from './DatePicker';

type TextKey = Exclude<keyof GroupFormValues, 'cycle' | 'category'>;

export default function GroupForm({
  initial, mode, seatsUsed = 1, onSubmit,
}: {
  initial: GroupFormValues;
  mode: 'create' | 'edit';
  seatsUsed?: number;                                   // แก้ไข: ห้ามลดจำนวนช่องต่ำกว่าที่นั่งที่ใช้/จองอยู่
  onSubmit: (input: CreateGroupInput) => Promise<void>;
}) {
  const { show, node: toast } = useToast();
  const { busy, guard } = useGuard(show);
  const [form, setForm] = useState<GroupFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState(false);
  const isEdit = mode === 'edit';
  const unit = cycleUnit(form.cycle);

  const clearErr = (k: string) => setErrors(e => { const n = { ...e }; delete n[k]; return n; });
  const set = (k: TextKey, v: string) => { setForm(f => ({ ...f, [k]: v })); clearErr(k); };

  function validate(): string | null {
    const e: Record<string, string> = {};
    let firstBad: string | null = null;
    const fail = (k: string, msg: string) => { e[k] = msg; if (!firstBad) firstBad = k; };

    if (!form.service_name.trim()) fail('service_name', 'กรุณากรอกชื่อบริการ');
    if (!validMoney(form.total_price)) fail('total_price', 'กรุณากรอกราคาที่มากกว่า 0 (ทศนิยมไม่เกิน 2 ตำแหน่ง)');
    if (!intInRange(form.max_slots, 2, MAX_SLOTS)) fail('max_slots', `จำนวนสมาชิกต้องเป็นจำนวนเต็ม 2–${MAX_SLOTS} คน`);
    else if (Number(form.max_slots) < seatsUsed) fail('max_slots', `ลดไม่ได้ — ตอนนี้มีสมาชิก/คนจองที่นั่งอยู่แล้ว ${seatsUsed} คน`);
    if (form.cycle === 'monthly') {
      if (!intInRange(form.billing_day, 1, 31)) fail('billing_date', 'กรุณาระบุวันที่เป็นจำนวนเต็ม 1–31');
    } else if (!form.billing_date_full) fail('billing_date', 'กรุณาเลือกวันตัดรอบบิล');
    if (!form.category) fail('category', 'กรุณาเลือกหมวดหมู่');
    if (!form.bank.trim()) fail('bank', 'กรุณากรอกธนาคาร/พร้อมเพย์');
    if (!form.account.trim()) fail('account', 'กรุณากรอกเลขบัญชี');
    if (!form.holder.trim()) fail('holder', 'กรุณากรอกชื่อบัญชี');

    setErrors(e);
    return firstBad;
  }

  function askSave() {
    const bad = validate();
    if (bad) {
      show('กรุณากรอกข้อมูลให้ครบก่อนบันทึก');
      document.querySelector<HTMLElement>(`[data-field="${bad}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setConfirm(true);
  }

  const doSave = () => guard(async () => {
    const billing_day = form.cycle === 'monthly' ? Number(form.billing_day) : Number(form.billing_date_full.slice(8, 10));
    await onSubmit({
      service_name: form.service_name.trim(),
      total_price: Number(form.total_price).toFixed(2),
      max_slots: Number(form.max_slots),
      billing_day,
      billing_date_full: form.cycle === 'yearly' ? form.billing_date_full : undefined,
      category: form.category as Category,
      bank_name: form.bank.trim(), bank_account: form.account.trim(), account_holder: form.holder.trim(),
      billing_cycle: form.cycle,
    });
    setConfirm(false);
  });

  const dayOk = intInRange(form.billing_day, 1, 31);

  return (
    <>
      <div className="form">
        <h2>{isEdit ? <>แก้ไขรายละเอียด<br />กลุ่ม</> : <>รายละเอียด<br />การสร้างกลุ่ม</>}</h2>

        <div className="field" data-field="service_name">
          <label>ชื่อบริการ</label>
          <input type="text" value={form.service_name} placeholder="ชื่อบริการ" maxLength={100}
            className={errors.service_name ? 'invalid' : ''} onChange={e => set('service_name', e.target.value)} />
          {errors.service_name && <p className="err">{errors.service_name}</p>}
        </div>

        <div className="field" data-field="total_price">
          <label>ราคา (บาท/{unit})</label>
          <div className="inputmoney">
            <input type="number" inputMode="decimal" value={form.total_price} placeholder="0.00" min={0} step="0.01"
              className={errors.total_price ? 'invalid' : ''} onChange={e => set('total_price', e.target.value)} />
            <span>THB</span>
          </div>
          {errors.total_price && <p className="err">{errors.total_price}</p>}
        </div>

        <div className="field" data-field="max_slots">
          <label>จำนวนสมาชิก (รวม Host)</label>
          <input type="number" inputMode="numeric" value={form.max_slots} placeholder="จำนวนสมาชิก" min={2} max={MAX_SLOTS} step={1}
            className={errors.max_slots ? 'invalid' : ''} onChange={e => set('max_slots', e.target.value)} />
          {isEdit && <p className="hint">ปัจจุบันใช้/จองที่นั่งแล้ว {seatsUsed} คน (รวมคนที่รออนุมัติ) — ลดต่ำกว่านี้ไม่ได้</p>}
          {errors.max_slots && <p className="err">{errors.max_slots}</p>}
        </div>

        <div className="field">
          <div className="toggle">
            <button type="button" aria-pressed={form.cycle === 'monthly'} onClick={() => setForm(f => ({ ...f, cycle: 'monthly' }))}>รายเดือน</button>
            <button type="button" aria-pressed={form.cycle === 'yearly'} onClick={() => setForm(f => ({ ...f, cycle: 'yearly' }))}>รายปี</button>
          </div>
        </div>

        {form.cycle === 'monthly' ? (
          <div className="field" data-field="billing_date">
            <label>วันที่เรียกเก็บเงิน</label>
            <input type="number" inputMode="numeric" value={form.billing_day} placeholder="1-31" min={1} max={31} step={1}
              className={errors.billing_date ? 'invalid' : ''} onChange={e => set('billing_day', e.target.value)} />
            <p className="hint">หากเดือนใดไม่มีวันที่ท่านเลือก ระบบจะนับในวันสุดท้ายของเดือนนั้นแทน
              {isEdit
                ? ' · ถ้าเปลี่ยนวัน ตารางเดิมจะใช้ต่อจนถึงวันใหม่ และช่วงรอยต่อคิดเงินตามสัดส่วนวัน'
                : dayOk ? ` · รอบบิลแรก: ${fmtDateTH(firstBillingDate(todayTH(), Number(form.billing_day)))}` : ''}</p>
            {errors.billing_date && <p className="err">{errors.billing_date}</p>}
          </div>
        ) : (
          <div className="field" data-field="billing_date">
            <label>วันตัดรอบบิล (ระบุวันที่สมัคร)</label>
            <DatePicker value={form.billing_date_full}
              invalid={!!errors.billing_date}
              onChange={v => set('billing_date_full', v)} />
            {errors.billing_date && <p className="err">{errors.billing_date}</p>}
          </div>
        )}

        <div className="field" data-field="category">
          <label>หมวดหมู่</label>
          <CategoryPicker value={form.category}
            onChange={c => { setForm(f => ({ ...f, category: c })); clearErr('category'); }} />
          {errors.category && <p className="err">{errors.category}</p>}
        </div>

        <ReminderAlert text="ระบบจะช่วยเตือนคุณก่อนถึงวันตัดรอบบิล 3 วัน" />

        <h3 className="subhead">รายละเอียดบัญชีธนาคาร</h3>

        <div className="field" data-field="bank">
          <label>ธนาคาร (หากเป็นพร้อมเพย์ให้ระบุเป็นพร้อมเพย์)</label>
          <input type="text" value={form.bank} placeholder="Ex. กสิกรไทย (K-Bank)/พร้อมเพย์" maxLength={50}
            className={errors.bank ? 'invalid' : ''} onChange={e => set('bank', e.target.value)} />
          {errors.bank && <p className="err">{errors.bank}</p>}
        </div>

        <div className="field" data-field="account">
          <label>เลขบัญชี</label>
          <input type="text" inputMode="numeric" value={form.account} placeholder="xxx-x-xxxxx-x" maxLength={20}
            className={errors.account ? 'invalid' : ''} onChange={e => set('account', e.target.value)} />
          {errors.account && <p className="err">{errors.account}</p>}
        </div>

        <div className="field" data-field="holder">
          <label>ชื่อบัญชี</label>
          <input type="text" value={form.holder} placeholder="ชื่อ นามสกุล ภาษาไทยหรืออังกฤษ" maxLength={100}
            className={errors.holder ? 'invalid' : ''} onChange={e => set('holder', e.target.value)} />
          <p className="hint">ข้อมูลบัญชีธนาคารของคุณจะถูกแชร์ให้กับสมาชิกในกลุ่มเพื่อความสะดวกในการโอนเงินคืนเท่านั้น</p>
          {errors.holder && <p className="err">{errors.holder}</p>}
        </div>

        <button type="button" className="btn primary" onClick={askSave}>{isEdit ? 'บันทึกการแก้ไข' : 'บันทึกข้อมูล'}</button>
        <div style={{ height: 24 }} />
      </div>

      {confirm && (
        <div className="veil" onClick={e => { if (e.target === e.currentTarget && !busy) setConfirm(false); }}>
          <div className="modal" style={{ textAlign: 'center' }}>
            <h3>{isEdit ? 'ยืนยันการแก้ไข' : 'กรุณายืนยันการบันทึก'}</h3>
            <p className="sub">{isEdit ? 'ตรวจสอบข้อมูลให้ครบถ้วน ก่อนบันทึกทับข้อมูลเดิม' : 'ตรวจสอบข้อมูลให้ครบถ้วน ก่อนทำการบันทึก'}</p>
            <div className="modal-actions">
              <button className="btn primary" disabled={busy} onClick={doSave}>Confirm</button>
              <button className="btn ghost" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {toast}
    </>
  );
}
