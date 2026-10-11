/* =====================================================================
   SubSub · HTTP client สำหรับ Backend · api/client.ts               [C4/H1/H2]
   ---------------------------------------------------------------------
   • แนบ LINE ID token ทุกคำขอ: Authorization: Bearer <idToken>
     backend verify token กับ LINE แล้วได้ line_uid → ห้ามเชื่อ userId จาก body
   • แปลงทุก error เป็น ApiError (api/errors.ts)
   ===================================================================== */
import { ApiError, codeFromStatus } from './errors';
import { getIdToken } from '../lib/liff';

export interface RequestOptions {
  body?: unknown;            // JSON body
  form?: FormData;           // multipart (อัปโหลดสลิป)
  signal?: AbortSignal;
}

export function createClient(baseUrl: string) {
  const root = baseUrl.replace(/\/+$/, '');
  return async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form;
    else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }

    let res: Response;
    try {
      res = await fetch(root + path, { method, headers, body, signal: opts.signal });
    } catch {
      throw new ApiError(0, 'network');
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    const data = text ? safeJson(text) : null;
    if (!res.ok) {
      const msg = data && typeof data === 'object' && 'message' in data ? String((data as { message: unknown }).message) : undefined;
      throw new ApiError(res.status, codeFromStatus(res.status), msg);
    }
    return data as T;
  };
}

function safeJson(t: string): unknown {
  try { return JSON.parse(t); } catch { return t; }
}
