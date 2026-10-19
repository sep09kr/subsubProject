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
    return this.push(lineUid, [{ type: 'text', text }]);
  }

  /** [F1] ส่งการ์ด Flex — ถ้า LINE ไม่รับ (เช่น JSON ผิดรูป) จะส่งเป็นข้อความธรรมดาแทน ไม่ให้แจ้งเตือนหาย */
  async pushFlex(lineUid: string, flex: Record<string, unknown>, fallbackText: string): Promise<boolean> {
    if (await this.push(lineUid, [flex])) return true;
    return this.pushText(lineUid, fallbackText);
  }

  private async push(lineUid: string, messages: Record<string, unknown>[]): Promise<boolean> {
    if (!env.lineMessagingToken) {
      this.logger.debug(`[LINE push mock] -> ${lineUid}: ${JSON.stringify(messages).slice(0, 300)}`);
      return false;
    }
    try {
      const res = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.lineMessagingToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ to: lineUid, messages }),
      });
      if (!res.ok) this.logger.warn(`LINE push ${res.status} -> ${lineUid}: ${(await res.text()).slice(0, 300)}`);
      return res.ok;
    } catch (e) {
      this.logger.warn(`LINE push failed -> ${lineUid}: ${(e as Error).message}`);
      return false;
    }
  }
}
