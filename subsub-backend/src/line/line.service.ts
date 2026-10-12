import { Injectable, Logger } from '@nestjs/common';
import { env } from '../common/env';

/**
 * ส่งข้อความผ่าน LINE Messaging API (push) — ใช้ global fetch
 * ref: https://developers.line.biz/en/reference/messaging-api/#send-push-message
 * ถ้าไม่ได้ตั้ง token จะ log ไว้เฉย ๆ (ไม่ throw) เพื่อให้ dev ทำงานต่อได้
 */
@Injectable()
export class LineService {
  private readonly logger = new Logger(LineService.name);

  async pushText(lineUid: string, text: string): Promise<boolean> {
    if (!env.lineMessagingToken) {
      this.logger.debug(`[LINE push mock] -> ${lineUid}: ${text}`);
      return false;
    }
    try {
      const res = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.lineMessagingToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ to: lineUid, messages: [{ type: 'text', text }] }),
      });
      return res.ok;
    } catch (e) {
      this.logger.warn(`LINE push failed -> ${lineUid}: ${(e as Error).message}`);
      return false;
    }
  }
}
