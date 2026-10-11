/* SubSub · ค่าเริ่มต้น/ชนิดของฟอร์มกลุ่ม (แยกจาก GroupForm.tsx ให้ Fast Refresh ทำงานถูก) */
import type { BillingCycleKind, Category } from '../shared/types';

export type GroupFormValues = {
  service_name: string; total_price: string; max_slots: string;
  billing_day: string; billing_date_full: string;
  bank: string; account: string; holder: string;
  cycle: BillingCycleKind; category: Category | '';
};

export const EMPTY_GROUP_FORM: GroupFormValues = {
  service_name: '', total_price: '', max_slots: '',
  billing_day: '', billing_date_full: '', bank: '', account: '', holder: '',
  cycle: 'monthly', category: '',
};
