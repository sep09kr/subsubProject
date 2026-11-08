/* =====================================================================
   SubSub · DataSource ที่เรียก Backend จริง · api/http.ts           [C4]
   ---------------------------------------------------------------------
   เปิดใช้เมื่อกำหนด VITE_API_URL (ดู api/index.ts)
   ตาราง endpoint นี้ = สัญญา (contract) ที่ทีม backend ต้องทำให้ตรง
   ---------------------------------------------------------------------
   กติกาฝั่ง backend:
     • ทุก endpoint ต้องมี Authorization: Bearer <LINE ID token> → ระบุผู้ใช้จาก token
     • ยอดเงินทุกยอด (amount) backend คำนวณเองด้วย shared/billing.ts — ห้ามรับจาก client
     • สลิปส่งเป็น multipart field "slip" → backend อัปโหลดขึ้น storage แล้วเก็บแค่ slip_url
   ===================================================================== */
import type { DataSource } from './types';
import { createClient } from './client';
import { session } from './session';
import type { User } from '../shared/types';

const enc = encodeURIComponent;

function slipForm(slip: Blob): FormData {
  const f = new FormData();
  f.append('slip', slip, 'slip.jpg');
  return f;
}

export function createHttpSource(baseUrl: string): DataSource {
  const req = createClient(baseUrl);
  return {
    async signIn(profile) {
      // backend: verify ID token (header) → upsert User (display_name/pic_user อัปเดตทุกครั้ง)
      const u = await req<User>('POST', '/api/auth/line', { body: { displayName: profile.displayName, pictureUrl: profile.pictureUrl ?? '' } });
      session.set(u);
      return u;
    },
    me: () => session.me(),

    getMyGroups:      ()          => req('GET', '/api/my-groups'),
    createGroup:      (input)     => req('POST', '/api/groups', { body: input }),
    updateGroup:      (id, input) => req('PATCH', `/api/groups/${enc(id)}`, { body: input }),
    getGroup:         (id)        => req('GET', `/api/groups/${enc(id)}`),
    deleteGroup:      (id)        => req('DELETE', `/api/groups/${enc(id)}`).then(() => true),
    billingInfo:      (id)        => req('GET', `/api/groups/${enc(id)}/billing`),
    approvePayment:   (pid)       => req('POST', `/api/slips/${enc(pid)}/verify`),
    rejectPayment:    (pid, reason) => req('POST', `/api/slips/${enc(pid)}/reject`, { body: { reason } }),
    remindMember:     (gid, uid)  => req('POST', `/api/groups/${enc(gid)}/members/${enc(uid)}/remind`).then(() => true),

    findGroupByCode:  (code)      => req('GET', `/api/invites/${enc(code.replace(/[#\s-]/g, '').toUpperCase())}`),
    getGroupPreview:  (gid)       => req('GET', `/api/groups/${enc(gid)}/preview`),
    memberJoinStatus: (gid)       => req('GET', `/api/groups/${enc(gid)}/join-status`),
    memberQuote:      (gid)       => req('GET', `/api/groups/${enc(gid)}/quote`),
    joinGroupWithSlip:(gid, slip) => req('POST', `/api/groups/${enc(gid)}/join`, { form: slipForm(slip) }),

    getMemberGroups:  ()          => req('GET', '/api/my-groups?role=member'),
    getMyMembership:  (gid)       => req('GET', `/api/groups/${enc(gid)}/me`),
    submitMemberSlip: (gid, slip) => req('POST', `/api/groups/${enc(gid)}/slips`, { form: slipForm(slip) }),
    cancelSlip:       (gid)       => req('DELETE', `/api/groups/${enc(gid)}/slips/waiting`).then(() => true),
    cancelJoin:       (gid)       => req('DELETE', `/api/groups/${enc(gid)}/join`).then(() => true),
    requestLeave:     (gid)       => req('POST', `/api/groups/${enc(gid)}/leave`),
    confirmRenew:     (gid)       => req('POST', `/api/groups/${enc(gid)}/renew`).then(() => true).catch(() => false),
    cancelLeave:      (gid)       => req('DELETE', `/api/groups/${enc(gid)}/leave`),

    getMySubscriptions: ()        => req('GET', '/api/subscriptions'),
    getSubscription:  (id)        => req('GET', `/api/subscriptions/${enc(id)}`),
    addSubscription:  (input)     => req('POST', '/api/subscriptions', { body: input }),
    updateSubscription: (id, input) => req('PATCH', `/api/subscriptions/${enc(id)}`, { body: input }),
    endSubscription:  (id)        => req('POST', `/api/subscriptions/${enc(id)}/end`).then(() => true),
    markSubscriptionPaid:   (id)  => req('POST', `/api/subscriptions/${enc(id)}/paid`),
    unmarkSubscriptionPaid: (id)  => req('POST', `/api/subscriptions/${enc(id)}/unpaid`),

    getDashboard:     (year)      => req('GET', `/api/dashboard${year ? `?year=${year}` : ''}`),
    getSpendingHistory: ()        => req('GET', '/api/dashboard/history'),
    getSpendingTrend: (mode)      => req('GET', `/api/dashboard/trend?mode=${mode}`),
  };
}
