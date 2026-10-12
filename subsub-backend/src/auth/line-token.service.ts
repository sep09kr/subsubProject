import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { env } from '../common/env';

export interface LineProfile {
  lineUid: string; // sub
  displayName: string;
  picture?: string;
}

/**
 * ตรวจ id_token ที่ frontend (LIFF) ส่งมา กับ LINE
 * ref: https://developers.line.biz/en/reference/line-login/#verify-id-token
 * ใช้ global fetch ของ Node (>=18) — ไม่ต้องลง axios
 */
@Injectable()
export class LineTokenService {
  private readonly logger = new Logger(LineTokenService.name);

  async verifyIdToken(idToken: string): Promise<LineProfile> {
    try {
      const res = await fetch('https://api.line.me/oauth2/v2.1/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ id_token: idToken, client_id: env.lineLoginChannelId }),
      });
      if (!res.ok) throw new Error(`verify status ${res.status}`);
      const data = (await res.json()) as { sub?: string; name?: string; picture?: string };
      if (!data.sub) throw new Error('no sub in verified token');
      return { lineUid: data.sub, displayName: data.name ?? 'LINE User', picture: data.picture };
    } catch (e) {
      this.logger.warn(`LINE id_token verify failed: ${(e as Error).message}`);
      throw new UnauthorizedException('LINE token ไม่ถูกต้องหรือหมดอายุ');
    }
  }
}
