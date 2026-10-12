import { IsString } from 'class-validator';

export class JoinGroupDto {
  @IsString()
  slipUrl!: string; // สลิปแรกเข้า
}
